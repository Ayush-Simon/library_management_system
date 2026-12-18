module.exports = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Library catalogue · Ayush Simon Barwa</title>
<style>
body{font:17px/1.55 system-ui;color:#153731;background:#f8f6ed;max-width:740px;margin:7vh auto;padding:0 5vw}h1{font:clamp(40px,8vw,76px)/1.05 Georgia;margin:20px 0}small{letter-spacing:.12em}input{box-sizing:border-box;width:100%;font:inherit;padding:14px;background:white;border:1px solid;border-radius:6px}li{padding:16px 0;border-bottom:1px solid #bccac3}ul{list-style:none;padding:0}a{color:inherit}strong{display:block;font:24px Georgia}label{display:block;margin:30px 0 6px}
</style>
<main>
<small>AYUSH SIMON BARWA / LIBRARY API</small>
<h1>Library catalogue</h1>
<p>Search this small sample of books by title, author or subject. This preview runs in your browser and uses no student records.</p>
<label for="search">Search the collection</label>
<input type="search" id="search" placeholder="Try fiction or Austen">
<p role="status" id="count"></p><ul id="books"></ul>
<a href="https://github.com/Ayush-Simon/library_management_system">Explore the Express and MySQL API on GitHub →</a>
</main>
<script>
const collection = [
 ['Frankenstein','Mary Shelley','Science fiction'],
 ['Pride and Prejudice','Jane Austen','Fiction'],
 ['The Art of War','Sun Tzu','Strategy'],
 ['The Time Machine','H. G. Wells','Science fiction'],
 ['Walden','Henry David Thoreau','Nature']
];
const field=document.querySelector('input');
function render(){
 const matches=collection.filter(row=>row.join(' ').toLowerCase().includes(field.value.trim().toLowerCase()));
 document.querySelector('#count').textContent=matches.length ? matches.length+' of '+collection.length+' books' : 'No matches. Try a different word.';
 document.querySelector('ul').replaceChildren(...matches.map(([title,author,subject])=>{
 const item=document.createElement('li'), heading=document.createElement('strong');
 heading.textContent=title;
 item.append(heading,author+' · '+subject);
 return item;
 }));
}
field.addEventListener('input',render);
render();
</script>
</html>
`;
