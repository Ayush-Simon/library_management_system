require('dotenv').config();
const mysql = require('mysql2/promise');

async function seedDatabase() {
    try {
        // 👇 MAKE SURE THIS MATCHES YOUR server.js PASSWORD 👇
        const db = await mysql.createConnection({
            host: 'localhost',
            user: 'root',
            password: process.env.DB_PASSWORD,
            database: 'college_library'
        });

        console.log('Connected to MySQL Database...');
        console.log("Generating and injecting 10,000 books. This will take about 10-15 seconds...");

        const subjects = ['Computer Science', 'Philosophy', 'History', 'Digital Arts', 'Neuroscience', 'Engineering', 'Mathematics', 'Literature', 'Physics', 'Economics'];
        const adjs = ['The Hidden', 'Advanced', 'Fundamentals of', 'Modern', 'Classical', 'Echoes of', 'Mapping', 'The Art of', 'Applied', 'Elements of'];
        const nouns = ['Algorithms', 'Mind', 'Empires', 'Systems', 'Mechanics', 'Society', 'Machine Learning', 'Silence', 'Metropolis', 'Data Structures'];
        const firstNames = ['Alan', 'Ada', 'Grace', 'Linus', 'Tim', 'Margaret', 'Donald', 'Bjarne', 'James', 'Ken'];
        const lastNames = ['Turing', 'Lovelace', 'Hopper', 'Torvalds', 'Berners-Lee', 'Hamilton', 'Knuth', 'Stroustrup', 'Gosling', 'Thompson'];

        let successCount = 0;

        for (let i = 1; i <= 10000; i++) {
            // 1. Generate Book Data
            const title = `${adjs[Math.floor(Math.random() * adjs.length)]} ${nouns[Math.floor(Math.random() * nouns.length)]}`;
            const author = `${firstNames[Math.floor(Math.random() * firstNames.length)]} ${lastNames[Math.floor(Math.random() * lastNames.length)]}`;
            const subject = subjects[Math.floor(Math.random() * subjects.length)];
            const isbn = `978-${Math.floor(1000000000 + Math.random() * 9000000000)}`;
            const description = `A comprehensive exploration of ${title.toLowerCase()} covering modern methodologies.`;
            
            

            const premiumCovers = [
    "https://images.unsplash.com/photo-1544947950-fa07a98d237f?q=80&w=400&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1589829085413-56de8ae18c73?q=80&w=400&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1532012197267-da84d127e765?q=80&w=400&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1512820790803-83ca734da794?q=80&w=400&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1589998059171-988d887df646?q=80&w=400&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1481627834876-b7833e8f5570?q=80&w=400&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1511108690759-009324a90311?q=80&w=400&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1629196914548-18e39f37c385?q=80&w=400&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1521587760476-6c12a4b040da?q=80&w=400&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1543002588-bfa74002ed7e?q=80&w=400&auto=format&fit=crop"
];

const image_url = premiumCovers[Math.floor(Math.random() * premiumCovers.length)];

            // 2. Insert into Books Table
            const [bookResult] = await db.query(
                "INSERT INTO Books (title, author, isbn, subject, image_url, description) VALUES (?, ?, ?, ?, ?, ?)",
                [title, author, isbn, subject, image_url, description]
            );

            // 3. Generate Inventory Data using the new Book ID
            const copy_id = `CPY-${subject.substring(0,3).toUpperCase()}-${Math.floor(10000 + Math.random() * 90000)}-${i}`;
            const location_tag = `Shelf ${String.fromCharCode(65 + Math.floor(Math.random() * 26))}-${Math.floor(1 + Math.random() * 20)}`;
            
            // 4. Insert into Inventory Table
            await db.query(
                "INSERT INTO Inventory (copy_id, book_id, location_tag, status) VALUES (?, ?, ?, ?)",
                [copy_id, bookResult.insertId, location_tag, 'Available']
            );

            successCount++;
            if (successCount % 2000 === 0) {
                console.log(`... Successfully processed ${successCount} books ...`);
            }
        }

        console.log(`✅ Success! 10,000 books seamlessly injected into both Tables!`);
        process.exit();

    } catch (error) {
        console.error("\nDatabase Error:", error.message);
        process.exit(1);
    }
}

seedDatabase();