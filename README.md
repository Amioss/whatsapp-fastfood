# WhatsApp Fast-Food POC

A **proof-of-concept (POC)** for a fast-food ordering system via **WhatsApp**, fully open-source and dockerized.  
Clients can view the menu, select items, place orders, and see them in real-time on a dashboard.

---

## Features

- WhatsApp bot using [open-wa](https://openwa.dev/)
- Interactive menu: only available items can be chosen
- Orders stored in JSON (can be replaced with a database)
- Real-time dashboard for the fast-food
- Fully dockerized for easy deployment

---

## Tech Stack

- Node.js + Express
- open-wa for WhatsApp automation
- Docker + Docker Compose
- HTML/JS dashboard
- JSON for storing menu and orders

---

## Project Structure
whatsapp-fastfood/
├── README.md
├── docker-compose.yml
├── bot/
│ ├── Dockerfile
│ ├── package.json
│ ├── bot.js
│ ├── menu.json
│ └── public/
│ └── index.html
└── data/ # Persistent data (ignored by Git)


---

## Prerequisites

- Linux VM / Server
- Docker & Docker Compose installed
- WhatsApp account (Business or personal for testing)

---

## Setup & Run

1. Clone the repository:

```bash
git clone https://github.com/<your-username>/whatsapp-fastfood.git
cd whatsapp-fastfood

1. Clone the repository:

docker compose build
docker compose up -d

3. Scan the QR code in the logs with WhatsApp:
docker logs -f whatsapp-fastfood-bot

4. Open the dashboard in your browser:
http://<VM_IP>:3000/
