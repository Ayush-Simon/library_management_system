module.exports = function library() {
  const panel = document.querySelector("#panel"),
    nav = document.querySelector("nav"),
    notice = document.querySelector("#notice");
  let user,
    preview,
    search = "",
    page = 1,
    current = "Catalogue",
    version = 0;
  const staff = () => ["admin", "librarian"].includes(user?.role);
  const esc = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const date = (v) => new Date(v).toLocaleDateString();
  async function api(path, data, method = "POST", retries = 1) {
    const res = await fetch(
      "/api/" + path,
      data
        ? {
            method,
            headers: { "Content-Type": "application/json", "X-Library": "1" },
            body: JSON.stringify(data),
          }
        : {},
    );
    if (!data && retries && res.status === 503) {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      return api(path, data, method, retries - 1);
    }
    if (res.status === 401 && user) {
      user = null;
      current = "Sign in";
      await render();
    }
    const json = await res.json();
    if (!res.ok) throw Error(json.error || "Unable to complete request.");
    return json;
  }
  function action(label, name, key = "") {
    return `<button type="button" data-action="${name}" data-key="${esc(key)}">${esc(label)}</button>`;
  }
  const input = (name, label, type = "text", optional = false) =>
    `<label>${label}<input name="${name}" type="${type}" ${optional ? "" : "required"}></label>`;
  const select = (name, label, options) =>
    `<label>${label}<select name="${name}" required>${options.map(([value, text]) => `<option value="${esc(value)}">${esc(text)}</option>`).join("")}</select></label>`;
  const form = (path, fields, label, method = "POST") =>
    `<form data-path="${path}" data-method="${method}">${fields}<button>${label}</button></form>`;
  const row = (text, controls = "") =>
    `<div class="row"><span>${esc(text)}</span><div class="line">${controls}</div></div>`;
  const list = (items, fn) =>
    items.map(fn).join("") || "<p>No records yet.</p>";
  const drawer = (summary, body) =>
    `<details><summary>${summary}</summary>${body}</details>`;
  const pass = input("password", "Password", "password"),
    mail = input("email", "Email", "email");
  const copyFields =
    input("copy_id", "Copy code") + input("location_tag", "Shelf");
  async function catalogue() {
    const books = await api(
      "books?page=" + page + "&search=" + encodeURIComponent(search),
    );
    return `<h1>Library catalogue</h1><p>${preview ? "Preview collection · Account services are awaiting database setup." : user ? "Borrow up to five titles for 14 days. Return books at the library desk." : "Browse the shelves or sign in with your library account to borrow a book."}</p>
    <form id="search"><label>Title, author or subject<input name="search" type="search" value="${esc(search)}" placeholder="Try Austen or science fiction"></label><button>Search</button></form>
    <div class="grid">${
      books
        .map(
          (
            b,
          ) => `<article><small>${esc(b.subject)}</small><h3>${esc(b.title)}</h3><p>${esc(b.author)}</p>
    ${preview ? "" : `<p>${b.available} of ${b.total} available</p>${user && b.available > 0 ? action("Borrow", "borrow", b.id) : ""}`}
    ${staff() ? drawer("Add another copy", form("admin/books", '<input type="hidden" name="book_id" value="' + b.id + '">' + copyFields, "Add copy")) : ""}</article>`,
        )
        .join("") || "<p>No results. Try another search.</p>"
    }</div>
    <div class="line">${page > 1 ? action("Previous", "prev") : ""}${books.length === 20 ? action("Next", "next") : ""}</div>`;
  }
  async function content() {
    if (current === "Catalogue") return catalogue();
    if (current === "Sign in")
      return (
        '<div class="narrow"><h1>Sign in</h1>' +
        form("login", mail + pass, "Sign in") +
        "<p>Ask your library administrator for an account.</p></div>"
      );
    if (current === "My loans") {
      const loans = await api("my-books"),
        messages = await api("messages");
      return (
        "<h1>My loans</h1>" +
        list(loans, (l) =>
          row(
            l.title + " · " + l.copy,
            l.returned ? "Returned " + date(l.returned) : "Due " + date(l.due),
          ),
        ) +
        "<h2>Messages</h2>" +
        list(messages, (m) => row(m.message, date(m.sent)))
      );
    }
    if (current === "Account")
      return (
        "<h1>" +
        esc(user.name) +
        "</h1><p>" +
        esc(user.email) +
        " · " +
        esc(user.role) +
        '</p><div class="narrow"><h2>Update account</h2>' +
        form(
          "user/update",
          input("email", "Email to use", "email").replace(
            "<input",
            '<input value="' + esc(user.email) + '"',
          ) +
            input("current", "Current password", "password") +
            input("password", "New password (12+ characters)", "password"),
          "Save and sign out",
          "PUT",
        ) +
        "</div>" +
        action("Sign out", "logout")
      );
    if (current === "Desk") {
      const stats = await api("admin/stats"),
        loans = await api("admin/borrowed"),
        copies = await api("admin/inventory");
      return (
        `<h1>Circulation desk</h1><p>${stats.copies} copies · ${stats.borrowed} on loan · ${stats.members} members</p><h2>Active loans</h2>` +
        list(loans, (l) =>
          row(
            l.title +
              " · " +
              l.copy +
              " · " +
              l.name +
              " · " +
              (Date.parse(l.due) < Date.now() ? "Overdue since " : "Due ") +
              date(l.due),
            action("Message", "notify", l.member) +
              action("Check in", "return", l.copy),
          ),
        ) +
        "<h2>Inventory</h2>" +
        drawer(
          "Add a title",
          form(
            "admin/books",
            input("title", "Title") +
              input("author", "Author") +
              input("subject", "Subject") +
              input("isbn", "ISBN (optional)", "text", true) +
              copyFields,
            "Add book",
          ),
        ) +
        list(copies, (c) =>
          row(
            c.title + " · " + c.id + " · " + c.shelf,
            c.member ? "On loan" : action("Retire", "remove", c.id),
          ),
        )
      );
    }
    if (current === "Orders") {
      const vendors = await api("admin/vendors"),
        orders = await api("admin/orders");
      return (
        "<h1>Purchase orders</h1><p>Record orders placed with vendors. Mark deliveries here and add copies at the desk.</p>" +
        form("admin/vendors", input("name", "Vendor name"), "Add vendor") +
        (vendors.length
          ? form(
              "admin/orders",
              select(
                "vendor_id",
                "Vendor",
                vendors.map((v) => [v.id, v.name]),
              ) +
                input("book_title", "Book title") +
                input("quantity", "Quantity", "number"),
              "Record order",
            )
          : "") +
        list(orders, (o) =>
          row(
            o.name + " · " + o.title + " × " + o.quantity,
            o.received ? "Received" : action("Mark received", "receive", o.id),
          ),
        )
      );
    }
    const members = await api("users");
    return (
      "<h1>Members</h1>" +
      drawer(
        "Create an account",
        form(
          "admin/users/add",
          input("name", "Name") +
            mail +
            select("role", "Role", [
              ["student", "Student"],
              ["librarian", "Librarian"],
            ]) +
            input("password", "Password (12+ characters)", "password"),
          "Create",
        ),
      ) +
      list(members, (m) =>
        row(
          m.name + " · " + m.email + " · " + m.role,
          m.role === "admin"
            ? ""
            : action(
                "Make " + (m.role === "student" ? "librarian" : "student"),
                m.role === "student" ? "librarian" : "student",
                m.id,
              ),
        ),
      )
    );
  }
  async function render() {
    const v = ++version;
    if (user === undefined) {
      const state = await api("me");
      if (v !== version) return;
      user = state.user || null;
      preview = state.preview;
    }
    const tabs = [
      "Catalogue",
      ...(user
        ? [
            "My loans",
            ...(staff() ? ["Desk", "Orders"] : []),
            ...(user.role === "admin" ? ["Members"] : []),
            "Account",
          ]
        : preview
          ? []
          : ["Sign in"]),
    ];
    if (!tabs.includes(current)) current = "Catalogue";
    nav.innerHTML = tabs
      .map(
        (t) =>
          `<button data-tab="${t}" aria-current="${current === t}">${t}</button>`,
      )
      .join("");
    const html = await content();
    if (v === version) panel.innerHTML = html;
  }
  async function run(button, fn) {
    notice.textContent = "";
    button.disabled = true;
    try {
      const msg = await fn();
      if (msg === false) return;
      await render();
      notice.textContent = msg || "";
    } catch (e) {
      notice.textContent = e.message;
    } finally {
      button.disabled = false;
    }
  }
  document.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target,
      b = Object.fromEntries(new FormData(f));
    run(f.querySelector("button"), async () => {
      if (f.id === "search") {
        page = 1;
        search = b.search.trim();
        return;
      }
      await api(f.dataset.path, b, f.dataset.method);
      if (f.dataset.path === "user/update") {
        user = null;
        current = "Sign in";
        return "Saved. Sign in with your updated details.";
      }
      if (f.dataset.path === "login") {
        user = undefined;
        current = "Catalogue";
        return "Signed in.";
      }
      return "Saved.";
    });
  });
  document.addEventListener("click", (e) => {
    const button = e.target.closest("button[data-action],button[data-tab]");
    if (!button) return;
    run(button, async () => {
      const { action: a, key: k, tab } = button.dataset;
      if (tab) {
        current = tab;
        return;
      }
      if (a === "next" || a === "prev") {
        page += a === "next" ? 1 : -1;
        window.scrollTo(0, 0);
        return;
      }
      if (a === "notify") {
        const message = prompt("Message for this member");
        if (!message) return false;
        await api("admin/notify", { user_id: k, message });
        return "Message sent.";
      }
      if (a === "logout") {
        await api("logout", {});
        user = null;
        panel.replaceChildren();
        current = "Catalogue";
        return "Signed out.";
      }
      if (
        ["remove", "librarian", "student", "return"].includes(a) &&
        !confirm(button.textContent + " for this record?")
      )
        return false;
      if (a === "borrow") {
        await api("student/borrow", { book_id: k });
        return "Borrowed. See My loans for the due date.";
      }
      if (a === "return") await api("transactions/return", { copy_id: k });
      if (a === "remove")
        await api("admin/inventory/remove", { copy_id: k }, "PUT");
      if (a === "receive") await api("admin/orders/" + k, {}, "PUT");
      if (["librarian", "student"].includes(a))
        await api("admin/user-role", { user_id: k, new_role: a }, "PUT");
      return "Saved.";
    });
  });
  render().catch((e) => {
    notice.textContent = e.message;
    panel.innerHTML = '<h1>Library catalogue</h1><a href="/">Try again</a>';
  });
};
