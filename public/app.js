"use strict";
const $ = id => document.getElementById(id);
const nameSel = $("name"), pin = $("pin"), go = $("go"), result = $("result");
let people = [];

function setResult(html, isError = false) {
  result.className = isError ? "error" : "";
  result.replaceChildren(...html);
}
const el = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls || ""; e.textContent = text; return e; };

function refreshForm() {
  go.disabled = !nameSel.value || !/^\d{4,8}$/.test(pin.value);
}

async function loadPeople() {
  try {
    const res = await fetch("/api/people");
    if (!res.ok) throw new Error();
    people = (await res.json()).filter(p => !p.drawn).sort((a, b) => a.name.localeCompare(b.name));
    nameSel.replaceChildren(new Option(people.length ? "Select your name" : "Everyone has drawn 🎉", ""),
      ...people.map(p => new Option(p.name, p.name)));
    nameSel.disabled = !people.length;
  } catch {
    nameSel.replaceChildren(new Option("Could not load names", ""));
    setResult([el("div", "", "Cannot reach the server. Please refresh.")], true);
  }
  refreshForm();
}

$("form").addEventListener("submit", async e => {
  e.preventDefault();
  go.disabled = true;
  try {
    const res = await fetch("/api/draw", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: nameSel.value, pin: pin.value })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Something went wrong.");
    setResult([
      el("div", "label", "Your Christmas friend is"),
      el("div", "name", `🎁 ${data.result}`),
      el("div", "note", "Shh… keep it a secret! You can view it again later on the Participated page using your PIN.")
    ]);
    pin.value = "";
    await loadPeople();                                     // refresh "already drawn" state
  } catch (err) {
    setResult([el("div", "", err.message)], true);
  } finally {
    refreshForm();
  }
});

nameSel.addEventListener("change", () => { setResult([]); refreshForm(); });
pin.addEventListener("input", () => { pin.value = pin.value.replace(/\D/g, ""); refreshForm(); });
loadPeople();
