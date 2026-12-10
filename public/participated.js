"use strict";
const $ = id => document.getElementById(id);
const nameSel = $("name"), pin = $("pin"), go = $("go"), result = $("result");
const el = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
const setResult = (nodes, isError = false) => { result.className = isError ? "error" : ""; result.replaceChildren(...nodes); };
const refresh = () => { go.disabled = !nameSel.value || !/^\d{4,8}$/.test(pin.value); };

async function load() {
  try {
    const res = await fetch("/api/people");
    if (!res.ok) throw new Error();
    const all = await res.json();
    const drawn = all.filter(p => p.drawn).map(p => p.name).sort((a, b) => a.localeCompare(b));
    $("count").textContent = `${drawn.length} of ${all.length} have participated`;
    $("list").replaceChildren(...(drawn.length ? drawn.map(n => { const li = document.createElement("li"); li.textContent = n; return li; })
                                                 : [el("li", "", "Nobody yet")]));
    nameSel.replaceChildren(new Option("Select your name", ""), ...drawn.map(n => new Option(n, n)));
  } catch {
    $("count").textContent = "Cannot reach the server. Please refresh.";
  }
  refresh();
}

$("form").addEventListener("submit", async e => {
  e.preventDefault(); go.disabled = true;
  try {
    const res = await fetch("/api/draw", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: nameSel.value, pin: pin.value, view: true }) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Something went wrong.");
    setResult([el("div", "label", "Your Christmas friend is"), el("div", "name", `🎁 ${data.result}`), el("div", "note", "Keep it a secret!")]);
    pin.value = "";
  } catch (err) { setResult([el("div", "", err.message)], true); }
  finally { refresh(); }
});
nameSel.addEventListener("change", () => { setResult([]); refresh(); });
pin.addEventListener("input", () => { pin.value = pin.value.replace(/\D/g, ""); refresh(); });
load();
