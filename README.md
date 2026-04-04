# Library Management Sytem (Library ERP System)
A full-stack library management system featuring role-based authentication, an encrypted database, and a librarian procurement console.

## Tech Stack
* **Frontend:** HTML, Tailwind CSS, Vanilla JavaScript
* **Backend:** Node.js, Express, Bcrypt
* **Database:** MySQL

## How to Run Locally
1. Clone this repository to your machine.
2. Run `npm install` in the backend folder to install dependencies.
3. Create a `.env` file in the root directory and add your database password: `DB_PASSWORD=your_password`
4. Open MySQL Workbench and run the provided `database_backup.sql` file to restore the tables and dummy data.
5. Run `node server.js` to start the backend.
6. Open `login.html` using Live Server.

**Test Credentials:**
* Student: ayush@college.edu | pass: password123
* Admin: admin@college.edu | pass: password123
