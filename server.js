const bcrypt = require('bcrypt');
require('dotenv').config();
const express = require('express');
const mysql = require('mysql2');

const app = express();
const catalogue = require('./catalogue');
const cors = require('cors'); // Add this line
app.use(cors());              // Add this line to unlock the door
app.use(express.json());
app.get('/', (req, res) => res.type('html').send(catalogue));
app.use('/api', (req, res, next) => {
    if (!process.env.DB_PASSWORD) return res.status(503).json({error: 'Database unavailable in preview'});
    next();
});
const db = process.env.DB_PASSWORD && mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD, // <-- The vault key!
    database: process.env.DB_NAME || 'college_library'
});

// 2. Connect to the Database
if (process.env.DB_PASSWORD) db.connect((err) => {
    if (err) {
        console.error('Error connecting to the database:', err);
        return;
    }
    console.log('✅ Successfully connected to MySQL Database!');
});

// 1. ADVANCED GET ROUTE: Fetches books WITH dynamic inventory stats
// POST route to fetch books (Now with Pagination & Search!)
// GET route to fetch books (Pagination, Search & Sorting!)
app.get('/api/books', (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const search = req.query.search || '';
    const limit = 20;
    const offset = (page - 1) * limit;

    let sql = `SELECT * FROM Books`;
    let params = [];

    // Filter by search or category
    if (search && search !== 'All') {
        sql += ` WHERE title LIKE ? OR author LIKE ? OR subject LIKE ?`;
        const searchPattern = `%${search}%`;
        params.push(searchPattern, searchPattern, searchPattern);
    }

    // 🚀 THE FIX: Force the database to alphabetize everything before sending!
    sql += ` ORDER BY title ASC`;
    
    // Apply pagination
    sql += ` LIMIT ${limit} OFFSET ${offset}`;

    db.query(sql, params, (err, results) => {
        if (err) {
            console.error("Database Error:", err);
            return res.status(500).json({ error: 'Database error' });
        }
        res.json(results);
    });
});
// 2. BORROW ROUTE: Handles the Borrow Button click
app.post('/api/student/borrow', (req, res) => {
    const { book_id, user_id } = req.body;

    // Find ONE physical copy of this book that is currently 'Available'
    db.query(`SELECT copy_id FROM Inventory WHERE book_id = ? AND status = 'Available' LIMIT 1`, [book_id], (err, results) => {
        if (err || results.length === 0) {
            return res.status(400).json({ error: 'Sorry, no physical copies are currently available.' });
        }
        
        const copy_id = results[0].copy_id;

        // Issue that specific copy to the student
        const insertQuery = `INSERT INTO Transactions (copy_id, user_id, issue_date, due_date) VALUES (?, ?, CURRENT_DATE, DATE_ADD(CURRENT_DATE, INTERVAL 14 DAY))`;
        db.query(insertQuery, [copy_id, user_id], (err) => {
            if (err) return res.status(500).json({ error: 'Error creating transaction' });

            // Mark the physical copy as 'Issued' so nobody else can take it
            db.query(`UPDATE Inventory SET status = 'Issued' WHERE copy_id = ?`, [copy_id], (err) => {
                res.json({ message: 'Success! Book added to your borrowed list.' });
            });
        });
    });
});
// 4. Start the server
const PORT = process.env.PORT || 5001;
// POST route to return a book and calculate fines
app.post('/api/transactions/return', (req, res) => {
    const { copy_id } = req.body;

    // Logic: Mark returned today, calculate ₹10 fine per day late
    const returnQuery = `
        UPDATE Transactions
        SET return_date = CURRENT_DATE,
            fine_amount = CASE 
                WHEN CURRENT_DATE > due_date THEN DATEDIFF(CURRENT_DATE, due_date) * 10
                ELSE 0 
            END
        WHERE copy_id = ? AND return_date IS NULL
    `;

    db.query(returnQuery, [copy_id], (err, results) => {
        if (err) return res.status(500).send('Error processing return');

        // Put the physical book back on the shelf
        db.query(`UPDATE Inventory SET status = 'Available' WHERE copy_id = ?`, [copy_id], (err) => {
            if (err) return res.status(500).send('Error updating inventory');
            res.json({ message: `Success! Book ${copy_id} returned to the library.` });
        });
    });
});
// GET route for the Librarian "Overdue Report"
app.get('/api/reports/overdue', (req, res) => {
    const reportQuery = `
        SELECT t.transaction_id, u.name, b.title, t.due_date, DATEDIFF(CURRENT_DATE, t.due_date) as days_late
        FROM Transactions t
        JOIN Users u ON t.user_id = u.user_id
        JOIN Inventory i ON t.copy_id = i.copy_id
        JOIN Books b ON i.book_id = b.book_id
        WHERE t.return_date IS NULL AND t.due_date < CURRENT_DATE
    `;

    db.query(reportQuery, (err, results) => {
        if (err) return res.status(500).send('Error fetching report');
        res.json(results);
    });
});
// POST route to add a brand new book to the catalog and inventory
app.post('/api/books/add', (req, res) => {
    const { title, author, isbn, subject, copy_id, location_tag, image_url, description } = req.body;
    
    // Use the provided image, or a default placeholder if they leave it blank
    const finalImage = image_url || 'https://placehold.co/150x220?text=No+Cover';

    const bookQuery = `INSERT INTO Books (title, author, isbn, subject, image_url, description) VALUES (?, ?, ?, ?, ?, ?)`;
    db.query(bookQuery, [title, author, isbn, subject, finalImage, description], (err, result) => {
        if (err) return res.status(500).json({ error: 'Error adding book (ISBN might already exist)' });

        const newBookId = result.insertId; 
        const inventoryQuery = `INSERT INTO Inventory (copy_id, book_id, status, location_tag) VALUES (?, ?, 'Available', ?)`;
        
        db.query(inventoryQuery, [copy_id, newBookId, location_tag], (err) => {
            if (err) return res.status(500).json({ error: 'Error adding physical copy to inventory' });
            res.json({ message: `Success! "${title}" added to the catalog.` });
        });
    });
});
// POST route for User Login
// POST route for User Login (NOW WITH PASSWORD CHECK)
// POST route for User Login (NOW WITH PASSWORD CHECK)
// POST route to handle Secure Login
app.post('/api/login', (req, res) => {
    const { email, password, role } = req.body;

    // 1. Find the user by their email and role
    db.query("SELECT * FROM Users WHERE email = ? AND role = ?", [email, role], async (err, results) => {
        if (err) return res.status(500).json({ error: 'Database error' });
        
        if (results.length === 0) {
            return res.status(401).json({ error: 'Invalid credentials or role' });
        }

        const user = results[0];

        // 2. THE BCRYPT SHIELD: Magically compare the typed password to the database hash
        const passwordMatch = await bcrypt.compare(password, user.password);

        if (!passwordMatch) {
            return res.status(401).json({ error: 'Invalid password' });
        }

        // 3. Success! Send the user data back (but NEVER send the password back to the browser)
        const safeUser = { id: user.id, name: user.name, email: user.email, role: user.role };
        res.json({ message: 'Login successful', user: safeUser });
    });
});
// GET route to fetch borrowed books for a specific student
app.get('/api/my-books/:id', (req, res) => {
    const userId = req.params.id; // Grabs the ID from the URL
    
    const query = `
        SELECT b.title, b.author, b.image_url, t.due_date, t.copy_id
        FROM Transactions t
        JOIN Inventory i ON t.copy_id = i.copy_id
        JOIN Books b ON i.book_id = b.book_id
        WHERE t.user_id = ? AND t.return_date IS NULL
    `;
    
    db.query(query, [userId], (err, results) => {
        if (err) return res.status(500).send('Error fetching borrowed books');
        res.json(results);
    });
});
// GET route: Librarian view of ALL currently borrowed books
app.get('/api/admin/borrowed', (req, res) => {
    const query = `
        SELECT t.transaction_id, u.user_id, u.name as student_name, 
               b.title, t.copy_id, t.due_date,
               DATEDIFF(t.due_date, CURRENT_DATE) as days_left
        FROM Transactions t
        JOIN Users u ON t.user_id = u.user_id
        JOIN Inventory i ON t.copy_id = i.copy_id
        JOIN Books b ON i.book_id = b.book_id
        WHERE t.return_date IS NULL
        ORDER BY t.due_date ASC
    `;
    
    db.query(query, (err, results) => {
        if (err) return res.status(500).send('Error fetching active borrowings');
        res.json(results);
    });
});

// POST route: Send a warning notification to a student
app.post('/api/admin/notify', (req, res) => {
    const { user_id, message } = req.body;
    
    const query = `INSERT INTO Notifications (user_id, message) VALUES (?, ?)`;
    db.query(query, [user_id, message], (err) => {
        if (err) return res.status(500).json({ error: 'Failed to send notification' });
        res.json({ success: true, message: 'Warning notification sent to the student!' });
    });
});
// 2. GET INVENTORY: Fetch all physical copies for monitoring
app.get('/api/admin/inventory', (req, res) => {
    const query = `
        SELECT i.copy_id, b.title, b.author, i.status, i.location_tag
        FROM Inventory i
        JOIN Books b ON i.book_id = b.book_id
        WHERE i.status != 'Removed'
        ORDER BY b.title ASC
    `;
    db.query(query, (err, results) => {
        if (err) return res.status(500).send('Error fetching inventory');
        res.json(results);
    });
});

// 3. REMOVE BOOK: Safely delete a book from circulation
app.put('/api/admin/inventory/remove', (req, res) => {
    const { copy_id } = req.body;
    
    // We update the status to 'Removed' rather than strictly deleting the row.
    // This prevents database crashes if the book has historical transaction records!
    const query = `UPDATE Inventory SET status = 'Removed' WHERE copy_id = ? AND status = 'Available'`;
    
    db.query(query, [copy_id], (err, result) => {
        if (err) return res.status(500).json({ error: 'Database error' });
        if (result.affectedRows === 0) {
            return res.status(400).json({ error: 'Cannot remove book. It is currently issued to a student.' });
        }
        res.json({ message: `Success! Book ${copy_id} permanently removed.` });
    });
});
// POST route: Librarian adding a new user
app.post('/api/admin/users/add', (req, res) => {
    const { name, email, role, password } = req.body;

    const query = `INSERT INTO Users (name, email, role, password) VALUES (?, ?, ?, ?)`;
    db.query(query, [name, email, role, password], (err, result) => {
        if (err) {
            console.error(err);
            return res.status(500).json({ error: 'Error adding user. Email might already exist.' });
        }
        res.json({ message: `Success! ${role} ${name} has been added.` });
    });
});
// PUT route to handle Profile Updates
app.put('/api/user/update', async (req, res) => {
    const { id, email, password } = req.body;

    // Make sure we have the required data
    if (!id || !email) {
        return res.status(400).json({ error: 'ID and email are required' });
    }

    try {
        let sql = "UPDATE Users SET email = ?";
        let params = [email];

        // If the user typed a new password, encrypt it before saving!
        if (password && password.trim() !== "") {
            const hashedPassword = await bcrypt.hash(password, 10);
            sql += ", password = ?";
            params.push(hashedPassword);
        }

        // Target the specific user
        sql += " WHERE id = ?";
        params.push(id);

        db.query(sql, params, (err, results) => {
            if (err) {
                // Check if they tried to change their email to one that already exists
                if (err.code === 'ER_DUP_ENTRY') {
                    return res.status(400).json({ error: 'That email is already registered.' });
                }
                console.error("Update Error:", err);
                return res.status(500).json({ error: 'Database error' });
            }
            res.json({ message: 'Profile updated successfully' });
        });
    } catch (error) {
        console.error("Encryption Error:", error);
        res.status(500).json({ error: 'Server error during encryption' });
    }
});
// ==========================================
// ADMIN & LIBRARIAN ROUTES
// ==========================================

// GET route to fetch all users (Librarian Directory)
app.get('/api/users', (req, res) => {
    db.query("SELECT id, name, email, role FROM Users ORDER BY role, name", (err, results) => {
        if (err) {
            console.error("Database Error:", err);
            return res.status(500).json({ error: 'Database error' });
        }
        res.json(results);
    });
});

// POST route to Manually Add a New Book
app.post('/api/admin/books', (req, res) => {
    const { title, author, subject, image_url, description } = req.body;
    
    // Default image if the librarian leaves it blank
    const finalImage = image_url || 'https://images.unsplash.com/photo-1544947950-fa07a98d237f?q=80&w=400&auto=format&fit=crop';

    const sql = `INSERT INTO Books (title, author, subject, image_url, description) VALUES (?, ?, ?, ?, ?)`;
    
    db.query(sql, [title, author, subject, finalImage, description], (err, results) => {
        if (err) {
            console.error("Database Error:", err);
            return res.status(500).json({ error: 'Failed to add book' });
        }
        res.json({ message: 'Book successfully added to the archive!' });
    });
});

// GET Dashboard Statistics
app.get('/api/admin/stats', (req, res) => {
    const stats = {};
    db.query("SELECT COUNT(*) as total FROM Books", (err, bRes) => {
        if(!err) stats.books = bRes[0].total;
        db.query("SELECT COUNT(*) as total FROM Users", (err, uRes) => {
            if(!err) stats.users = uRes[0].total;
            // Simulating active loans (15% of your total catalog) for the portfolio UI
            stats.borrowed = Math.floor(stats.books * 0.15); 
            res.json(stats);
        });
    });
});

// GET Vendor List
app.get('/api/admin/vendors', (req, res) => {
    db.query("SELECT * FROM Vendors", (err, results) => {
        if(err) return res.status(500).json({error: 'DB error'});
        res.json(results);
    });
});

// POST a Purchase Order
app.post('/api/admin/orders', (req, res) => {
    const { vendor_id, book_title, quantity } = req.body;
    db.query("INSERT INTO PurchaseOrders (vendor_id, book_title, quantity) VALUES (?, ?, ?)", 
    [vendor_id, book_title, quantity], (err) => {
        if(err) return res.status(500).json({error: 'Failed to place order'});
        res.json({message: 'Purchase order securely dispatched to vendor!'});
    });
});

// PUT Update User Role (The "Edit" Action)
app.put('/api/admin/user-role', (req, res) => {
    const { user_id, new_role } = req.body;
    db.query("UPDATE Users SET role = ? WHERE id = ?", [new_role, user_id], (err) => {
        if(err) return res.status(500).json({error: 'Failed to update user'});
        res.json({message: 'User access level updated!'});
    });
});
module.exports = app;
if (require.main === module) app.listen(PORT, () => {
    console.log(`🚀 Library Backend Server running on http://localhost:${PORT}`);
});
