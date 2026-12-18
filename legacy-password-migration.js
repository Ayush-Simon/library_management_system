if(process.env.LEGACY_MIGRATION!=="confirm")throw Error("Legacy schema only. This script is not part of the current application.");
require('dotenv').config();
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');

async function secureDatabase() {
    try {
        const db = await mysql.createConnection({
            host: 'localhost',
            user: 'root',
            password: process.env.DB_PASSWORD,
            database: 'college_library'
        });

        console.log("Scanning for unencrypted passwords...");

        // 1. Fetch all users from your database
        const [users] = await db.query("SELECT id, password FROM Users");

        // 2. Loop through and encrypt each one
        for (let user of users) {
            // Bcrypt hashes always start with $2b$. This checks if it's already encrypted!
            if (!user.password.startsWith('$2b$')) {
                // Scramble the password with a "salt" factor of 10
                const hashedPassword = await bcrypt.hash(user.password, 10);
                
                // Update the database with the new gibberish string
                await db.query("UPDATE Users SET password = ? WHERE id = ?", [hashedPassword, user.id]);
            }
        }

        console.log("✅ Success! All passwords have been converted to bcrypt hashes.");
        process.exit();

    } catch (error) {
        console.error("Error:", error.message);
        process.exit(1);
    }
}

secureDatabase();