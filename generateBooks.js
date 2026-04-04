const fs = require('fs');

// Data banks for random generation
const subjects = ['Computer Science', 'Philosophy', 'History', 'Digital Arts', 'Neuroscience', 'Engineering', 'Mathematics', 'Literature', 'Physics', 'Economics'];
const adjs = ['The Hidden', 'Advanced', 'Fundamentals of', 'Modern', 'Classical', 'Echoes of', 'Mapping', 'The Art of', 'Applied', 'Elements of'];
const nouns = ['Algorithms', 'Mind', 'Empires', 'Systems', 'Mechanics', 'Society', 'Machine Learning', 'Silence', 'Metropolis', 'Data Structures'];
const firstNames = ['Alan', 'Ada', 'Grace', 'Linus', 'Tim', 'Margaret', 'Donald', 'Bjarne', 'James', 'Ken'];
const lastNames = ['Turing', 'Lovelace', 'Hopper', 'Torvalds', 'Berners-Lee', 'Hamilton', 'Knuth', 'Stroustrup', 'Gosling', 'Thompson'];

// Create a write stream for the CSV file
const stream = fs.createWriteStream('books_10000.csv');

// Write the CSV Header (matching your database columns)
stream.write('title,author,isbn,subject,copy_id,location_tag,image_url,description\n');

console.log("Generating 10,000 books... please wait.");

for (let i = 1; i <= 10000; i++) {
    // Generate Random Data
    const title = `${adjs[Math.floor(Math.random() * adjs.length)]} ${nouns[Math.floor(Math.random() * nouns.length)]}`;
    const author = `${firstNames[Math.floor(Math.random() * firstNames.length)]} ${lastNames[Math.floor(Math.random() * lastNames.length)]}`;
    const subject = subjects[Math.floor(Math.random() * subjects.length)];
    
    // Generate unique IDs
    const isbn = `978-${Math.floor(1000000000 + Math.random() * 9000000000)}`;
    const copy_id = `CPY-${subject.substring(0,3).toUpperCase()}-${1000 + i}`;
    const location_tag = `Shelf ${String.fromCharCode(65 + Math.floor(Math.random() * 26))}-${Math.floor(1 + Math.random() * 20)}`;
    
    // Use Placehold.co to generate a unique cover color for every subject
    const colors = ['001b1b', '4c56af', '959efd', '096969', 'ba1a1a'];
    const color = colors[Math.floor(Math.random() * colors.length)];
    const image_url = `https://placehold.co/150x220/${color}/ffffff?text=${subject.split(' ')[0]}`;
    
    const description = `A comprehensive exploration of ${title.toLowerCase()} covering modern methodologies and historical contexts.`;

    // Write row to CSV (wrapping text in quotes handles spaces safely)
    stream.write(`"${title}","${author}","${isbn}","${subject}","${copy_id}","${location_tag}","${image_url}","${description}"\n`);
}

stream.end();
console.log("✅ Success! books_10000.csv has been created in your folder.");