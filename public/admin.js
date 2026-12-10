"use strict";
const $ = id => document.getElementById(id);
let auth = null;                                             // kept in memory only, gone on refresh

function msg(text, isError = true) {
  $("result").className = isError ? "error" : "";
  $("result").textContent = text;
}
async function api(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: { ...opts.headers, Authorization: auth } });
  return res;
}
function show(loggedIn) {
  $("login").hidden = loggedIn; $("panel").hidden = !loggedIn;
  $("card").classList.toggle("wide", loggedIn);
}

async function loadRows() {
  const res = await api("/api/admin/export");
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to load.");
  $("rows").replaceChildren(...data.map(r => {
    const tr = document.createElement("tr");
    for (const t of [r.giver, r.receiver, r.revealed ? "Yes" : "No"]) {
      const td = document.createElement("td"); td.textContent = t; tr.append(td);
    }
    return tr;
  }));
}

$("login").addEventListener("submit", async e => {
  e.preventDefault();
  auth = "Basic " + btoa(unescape(encodeURIComponent($("user").value + ":" + $("pass").value)));
  try { await loadRows(); msg("", false); show(true); $("pass").value = ""; }
  catch (err) { auth = null; msg(err.message); }
});

$("csv").addEventListener("click", async () => {
  const res = await api("/api/admin/export.csv");
  if (!res.ok) return msg((await res.json()).error);
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: "christmas-friends.csv" });
  a.click(); URL.revokeObjectURL(url);
});

$("reset").addEventListener("click", async () => {
  const typed = prompt("This permanently erases ALL participation data and PINs and creates a brand-new random draw. Type RESET to confirm.");
  if (typed !== "RESET") return;
  const res = await api("/api/admin/reset", { method: "POST" });
  if (!res.ok) return msg((await res.json()).error);
  await loadRows(); msg("All data cleared. A fresh draw was created.", false);
});

$("logout").addEventListener("click", () => { auth = null; $("rows").replaceChildren(); show(false); msg("", false); });
