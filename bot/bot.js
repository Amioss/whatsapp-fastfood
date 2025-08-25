const wa = require("@open-wa/wa-automate");
const express = require("express");
const fs = require("fs");
const path = require("path");
const qrcode = require("qrcode-terminal");

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, "..", "data");
const SESSION_DIR = path.join(DATA_DIR, "session");
const COMMANDES_FILE = path.join(DATA_DIR, "commandes.json");
const CLIENTS_FILE = path.join(DATA_DIR, "clients.json");
const CONVO_FILE = path.join(DATA_DIR, "conversations.json");
const MENU_FILE = path.join(__dirname, "menu.json");
const BOISSONS_FILE = path.join(__dirname, "boissons.json");

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(SESSION_DIR, { recursive: true });

const readJSON = (file, fallback) => { try { return JSON.parse(fs.readFileSync(file, "utf-8")); } catch { return fallback; } };
const writeJSON = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2));

let commandes = readJSON(COMMANDES_FILE, []);
let knownClients = new Set(readJSON(CLIENTS_FILE, []));
let conversations = readJSON(CONVO_FILE, {});

const readMenu = () => readJSON(MENU_FILE, {});
const readBoissons = () => readJSON(BOISSONS_FILE, {});
const nextId = () => commandes.length ? Math.max(...commandes.map(c => c.id)) + 1 : 1;

// --- Express ---
const app = express();
app.use(express.json());
app.use("/", express.static(path.join(__dirname, "public")));

app.get("/api/commandes", (req, res) => res.json(commandes));
app.get("/api/catalogue", (req, res) => res.json(readMenu()));
app.get("/api/boissons", (req, res) => res.json(readBoissons()));

let waClientRef = null;
app.post("/api/commandes/:id/ready", async (req, res) => {
  const id = Number(req.params.id);
  const cmd = commandes.find(c => c.id === id);
  if (!cmd) return res.status(404).json({ error: "Commande introuvable" });
  cmd.status = "prête";
  writeJSON(COMMANDES_FILE, commandes);
  try {
    if (!waClientRef) throw new Error("Client WhatsApp non initialisé");
    await waClientRef.sendText(cmd.client, `✅ Votre commande *${cmd.plat}* est prête. Merci !`);
  } catch (err) { console.error("Erreur ready:", err.message); }
  res.json({ ok: true });
});

app.listen(PORT, () => console.log(`📡 API+Dashboard: http://localhost:${PORT}`));

// --- WhatsApp ---
const CHROME_PATH = process.env.CHROME_PATH || "/usr/bin/chromium";
const qrCallback = (qr) => { try { qrcode.generate(qr, { small: true }); } catch {} };

wa.create({
  sessionDataPath: SESSION_DIR,
  multiDevice: true,
  headless: true,
  executablePath: CHROME_PATH,
  qrTimeout: 0,
  authTimeout: 0,
  qrLogSkip: false,
  killProcessOnBrowserClose: false,
  popup: false
}, qrCallback).then(client => {
  waClientRef = client;
  console.log("✅ Bot WhatsApp connecté");

  client.onMessage(async message => {
    const user = (message.from || "").trim();
    const text = (message.body || "").trim();

    if (!knownClients.has(user)) {
      knownClients.add(user);
      writeJSON(CLIENTS_FILE, Array.from(knownClients));
      conversations[user] = {
        step: 1,
        commandeActuelle: {},
        commandesCompletes: []
      };
      writeJSON(CONVO_FILE, conversations);
      const menu = readMenu();
      let reply = "🍕 *Bienvenue !* Voici notre menu :\n\n";
      Object.keys(menu).forEach(k => { reply += `${k}️⃣ ${menu[k]}\n`; });
      reply += "\n👉 Réponds par le numéro de ton choix.";
      await client.sendText(user, reply);
      return;
    }

    if (!conversations[user]) {
      conversations[user] = { step: 1, commandeActuelle: {}, commandesCompletes: [] };
    }

    const convo = conversations[user];
    const menu = readMenu();
    const boissons = readBoissons();

    switch (convo.step) {
      case 1: // Choix plat
        if (menu[text]) {
          convo.commandeActuelle.plat = menu[text];
          convo.step = 2;
          writeJSON(CONVO_FILE, conversations);
          await client.sendText(user, "Quelle sauce voulez-vous ?\n1️⃣ Harissa\n2️⃣ Huile piquante\n3️⃣ Mayonnaise\n4️⃣ Sans");
        } else {
          await client.sendText(user, "Merci de choisir un numéro valide du menu.");
        }
        return;

      case 2: // Choix sauce
        const sauces = { "1": "Harissa", "2": "Huile piquante", "3": "Mayonnaise", "4": "Sans" };
        if (sauces[text]) {
          convo.commandeActuelle.sauce = sauces[text];
          convo.step = 3;
          writeJSON(CONVO_FILE, conversations);
          let boissonsTxt = "Choisissez vos boissons (séparez par des virgules si plusieurs) :\n";
          Object.keys(boissons).forEach(k => { boissonsTxt += `${k}️⃣ ${boissons[k]}\n`; });
          await client.sendText(user, boissonsTxt);
        } else {
          await client.sendText(user, "Merci de choisir une sauce valide (1 à 4).");
        }
        return;

      case 3: // Choix boissons
        const choixBoissons = text.split(",").map(t => t.trim()).filter(t => boissons[t]);
        if (choixBoissons.length === 0) choixBoissons.push("Aucune");
        convo.commandeActuelle.boissons = choixBoissons.map(n => boissons[n]);
        convo.step = 4;
        writeJSON(CONVO_FILE, conversations);
        await client.sendText(user, "Souhaitez-vous :\n1️⃣ Récupération au magasin\n2️⃣ Livraison à domicile");
        return;

      case 4: // Retrait / Livraison
        if (text === "1") { // Magasin
          convo.commandeActuelle.type = "magasin";
          convo.step = 6; // Passer à "Voulez-vous autre chose ?"
          convo.commandesCompletes.push(convo.commandeActuelle);
          convo.commandeActuelle = {};
          writeJSON(CONVO_FILE, conversations);
          await client.sendText(user, "✅ Commande enregistrée pour récupération au magasin.\nVoulez-vous autre chose ? (oui/non)");
        } else if (text === "2") { // Livraison
          convo.commandeActuelle.type = "livraison";
          convo.step = 5; // Numéro téléphone
          writeJSON(CONVO_FILE, conversations);
          await client.sendText(user, "Merci ! Veuillez saisir votre numéro de téléphone pour la livraison (ex: +2136xxxxxxx).");
        } else {
          await client.sendText(user, "Merci de choisir 1️⃣ ou 2️⃣");
        }
        return;

      case 5: // Numéro si livraison
        if (/^\+?\d{8,15}$/.test(text)) {
          convo.commandeActuelle.telephone = text;
          convo.commandesCompletes.push(convo.commandeActuelle);
          convo.commandeActuelle = {};
          convo.step = 6;
          writeJSON(CONVO_FILE, conversations);
          await client.sendText(user, "✅ Commande enregistrée pour livraison.\nVoulez-vous autre chose ? (oui/non)");
        } else {
          await client.sendText(user, "Merci d'indiquer un numéro valide (ex: +2136xxxxxxx).");
        }
        return;

      case 6: // Voulez-vous autre chose ?
        if (text.toLowerCase().includes("oui")) {
          convo.step = 1;
          writeJSON(CONVO_FILE, conversations);
          let reply = "🍕 Voici de nouveau le menu :\n\n";
          Object.keys(menu).forEach(k => { reply += `${k}️⃣ ${menu[k]}\n`; });
          reply += "\n👉 Répondez par le numéro du plat que vous voulez ajouter.";
          await client.sendText(user, reply);
        } else { // Non, terminer
          // Enregistrer toutes les commandes dans commandes.json
          convo.commandesCompletes.forEach(c => {
            c.id = nextId();
            c.client = user;
            c.timestamp = new Date().toISOString();
            c.status = "reçu";
            commandes.push(c);
          });
          writeJSON(COMMANDES_FILE, commandes);
          delete conversations[user];
          writeJSON(CONVO_FILE, conversations);
          await client.sendText(user, "✅ Toutes vos commandes sont enregistrées. Vous recevrez un message quand elles seront prêtes. Merci !");
        }
        return;

      default:
        convo.step = 1;
        writeJSON(CONVO_FILE, conversations);
        await client.sendText(user, "Recommençons la commande. Voici le menu :\n" + Object.keys(menu).map(k => `${k}️⃣ ${menu[k]}`).join("\n"));
    }
  });
}).catch(err => console.error("❌ Erreur open-wa:", err));
