// ==UserScript==
// @name         Patrilog Autofill
// @namespace    local
// @version      2.1
// @description  Pre-fills the Patrilog reservation form. Never clicks "Confirmer".
// @match        https://patrilog.com/*
// @match        https://www.patrilog.com/*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM.getValue
// @grant        GM.setValue
// ==/UserScript==

(async function () {
  "use strict";

  // ───────── 1) PROFILS: kaytktebo mn ⚙️ (kaytkhzno f browser dyalek ghir) ─────────
  const FIELDS = [
    ["cin", "CIN", "AB123456"],
    ["nom", "Nom", "ALAMI"],
    ["prenom", "Prénom", "Youssef"],
    ["ville", "Ville (kif kayban f la liste)", "Marrakech"],
    ["naissance", "Date de naissance (JJ/MM/AAAA)", "25/03/1998"],
    ["email", "Email (gmail)", "nom@gmail.com"],
    ["telephone", "Numéro de téléphone", "0612345678"],
    ["code", "Code PATCH", ""],
  ];
  // compatible Tampermonkey / Violentmonkey / Userscripts (Safari iPhone)
  const gv = (k, d) => Promise.resolve(
    typeof GM_getValue === "function" ? GM_getValue(k, d)
      : (typeof GM !== "undefined" && GM.getValue ? GM.getValue(k, d) : d));
  const sv = (k, v) => {
    try {
      if (typeof GM_setValue === "function") GM_setValue(k, v);
      else if (typeof GM !== "undefined" && GM.setValue) GM.setValue(k, v);
    } catch (e) {}
  };
  let profiles = [];
  try { profiles = JSON.parse(await gv("pl_profiles", "[]")); } catch (e) { profiles = []; }
  if (!Array.isArray(profiles)) profiles = [];
  if (!profiles.length) { // migration de la v1 (un seul profil)
    const old = { name: "Moi" };
    for (const [k] of FIELDS) old[k] = await gv("pl_" + k, "");
    if (FIELDS.some(([k]) => old[k])) profiles = [old];
  }
  let active = Number(await gv("pl_active", 0)) || 0;
  if (active >= profiles.length) active = 0;
  const persist = () => { sv("pl_profiles", JSON.stringify(profiles)); sv("pl_active", active); };
  const cur = () => profiles[active] || {};

  // ───────── 2) Reconnaissance des champs (par le texte du label) ─────────
  const RULES = [
    { key: "prenom",    re: /prenom|first ?name/ },
    { key: "naissance", re: /naissance|birth|date ?n\b/ },
    { key: "cin",       re: /\bcin\b|cnie|carte nationale|identite/ },
    { key: "email",     re: /mail|courriel/ },
    { key: "telephone", re: /\btel|phone|gsm|mobile|portable|whatsapp|numero/ },
    { key: "ville",     re: /ville|city/ },
    { key: "nom",       re: /\bnom\b|last ?name|family/ },
    { key: "code",      re: /code|patch|promo/ },
  ];

  const norm = (s) =>
    (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[*:_\-]/g, " ").replace(/\s+/g, " ").trim();

  function labelText(el) {
    const parts = [];
    if (el.id) {
      const l = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      if (l) parts.push(l.textContent);
    }
    const wrap = el.closest("label");
    if (wrap) parts.push(wrap.textContent);
    parts.push(el.getAttribute("aria-label") || "", el.placeholder || "");
    let txt = norm(parts.join(" "));
    if (!txt) {
      // fallback: label/span of the closest container that holds only this field
      let p = el.parentElement;
      for (let i = 0; i < 3 && p; i++, p = p.parentElement) {
        if (p.querySelectorAll("input,select,textarea").length === 1) {
          const l = p.querySelector("label, .label, span, p");
          if (l && !l.contains(el)) { txt = norm(l.textContent); break; }
        }
      }
    }
    return norm(txt + " " + (el.name || "") + " " + (el.id || ""));
  }

  function toISO(ddmmyyyy) {
    const m = ddmmyyyy.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
    return m ? m[3] + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0") : ddmmyyyy;
  }

  function setVal(el, value) {
    if (el.tagName === "SELECT") {
      const v = norm(value);
      const opts = Array.from(el.options);
      const opt =
        opts.find((o) => norm(o.textContent) === v || norm(o.value) === v) ||
        opts.find((o) => norm(o.textContent).includes(v));
      if (!opt) return false;
      el.value = opt.value;
    } else {
      const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
    }
    ["input", "change", "blur"].forEach((t) => el.dispatchEvent(new Event(t, { bubbles: true })));
    return true;
  }

  const visible = (el) => {
    const cs = getComputedStyle(el);
    return cs.display !== "none" && cs.visibility !== "hidden" && !el.closest("[hidden]");
  };

  // ───────── 3) Remplissage ─────────
  function run(manual) {
    const D = cur();
    const filled = [], missed = [];
    const fields = Array.from(document.querySelectorAll("input, select, textarea")).filter((el) => {
      const t = (el.type || "").toLowerCase();
      return !["hidden", "submit", "button", "checkbox", "radio", "file", "password"].includes(t) &&
        visible(el) && !el.closest("#pl-autofill-ui");
    });
    const used = new Set();

    fields.forEach((el) => {
      if (el.value && !manual) return;           // ma nktbch fo9 li ktbti nta
      const t = (el.type || "").toLowerCase();
      const label = labelText(el);
      let key = null;
      if (t === "email") key = "email";
      else if (t === "tel") key = "telephone";
      else if (t === "date") key = "naissance";
      else key = (RULES.find((r) => r.re.test(label)) || {}).key;
      if (!key || used.has(key)) return;
      const val = D[key];
      if (!val) return;
      const v = key === "naissance" && t === "date" ? toISO(val) : val;
      if (setVal(el, v)) { filled.push(key); used.add(key); }
      else missed.push(key);
    });

    const needed = FIELDS.map(([k]) => k).filter((k) => D[k] && !filled.includes(k));
    const fileInputs = document.querySelectorAll('input[type="file"]');
    fileInputs.forEach((f) => { f.style.outline = "3px solid #e11"; });

    if (filled.length || manual) {
      toast(
        "👤 " + (D.name || "—") + "\n" + (filled.length ? "✅ Rempli: " + filled.join(", ") : "Rien à remplir") +
        (needed.length ? "\n⚠️ Non rempli: " + needed.join(", ") : "") +
        (fileInputs.length ? "\n📎 Fiche CIN: choisis le fichier toi-même" : "") +
        "\n🛑 Vérifie puis clique sur Confirmer toi-même."
      );
    }
    console.log("[Patrilog Autofill]", { filled, missed, needed });
  }

  // ───────── 4) Petite interface ─────────
  const ui = document.createElement("div");
  ui.id = "pl-autofill-ui";
  ui.style.cssText = "position:fixed;right:14px;bottom:14px;z-index:2147483647;font:14px system-ui,sans-serif;display:flex;align-items:center";
  const sel = document.createElement("select");
  sel.style.cssText = "margin-right:6px;padding:9px 10px;border-radius:999px;border:1px solid #ccc;background:#fff;color:#111;font:13px system-ui,sans-serif;max-width:140px";
  sel.onchange = () => {
    active = Number(sel.value);
    persist();
    toast("👤 Profil: " + cur().name + "\nClique sur ⚡ Remplir pour remplir avec ce profil.");
  };
  function refreshSelect() {
    sel.innerHTML = "";
    profiles.forEach((p, i) => {
      const o = document.createElement("option");
      o.value = String(i);
      o.textContent = "👤 " + (p.name || "Profil " + (i + 1));
      sel.appendChild(o);
    });
    sel.value = String(active);
    sel.style.display = profiles.length > 1 ? "" : "none";
  }
  const btn = document.createElement("button");
  btn.textContent = "⚡ Remplir";
  btn.style.cssText = "background:#166534;color:#fff;border:0;border-radius:999px;padding:10px 16px;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.3)";
  btn.onclick = () => run(true);
  const gear = document.createElement("button");
  gear.textContent = "⚙️";
  gear.title = "Mes informations / profils";
  gear.style.cssText = "margin-left:6px;background:#fff;border:1px solid #ccc;border-radius:999px;padding:9px 12px;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.2)";
  gear.onclick = () => openSettings(false);
  ui.appendChild(sel);
  ui.appendChild(btn);
  ui.appendChild(gear);
  document.body.appendChild(ui);
  refreshSelect();

  function openSettings(newProfile) {
    if (document.getElementById("pl-settings")) return;
    let created = false;
    if (newProfile === true || !profiles.length) {
      profiles.push({ name: "" });
      active = profiles.length - 1;
      created = true;
    }
    const p = cur();
    const ov = document.createElement("div");
    ov.id = "pl-settings";
    ov.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;z-index:2147483647;font:14px system-ui,sans-serif";
    const box = document.createElement("div");
    box.style.cssText = "background:#fff;color:#111;border-radius:14px;padding:20px;width:min(420px,92vw);max-height:90vh;overflow:auto";
    const h = document.createElement("div");
    h.textContent = "Profil " + (active + 1) + "/" + profiles.length + " (kaytkhzno f browser dyalek ghir)";
    h.style.cssText = "font-weight:700;margin-bottom:12px";
    box.appendChild(h);
    const inputs = {};
    const addField = (k, label, ph) => {
      const l = document.createElement("label");
      l.style.cssText = "display:block;margin:8px 0 2px;font-size:12px;color:#444";
      l.textContent = label;
      const i = document.createElement("input");
      i.value = p[k] || "";
      i.placeholder = ph;
      i.style.cssText = "width:100%;box-sizing:border-box;padding:8px;border:1px solid #bbb;border-radius:8px;font-size:14px";
      inputs[k] = i;
      box.appendChild(l);
      box.appendChild(i);
    };
    addField("name", "Nom du profil (ex: Moi, Papa, Maman)", "Moi");
    FIELDS.forEach(([k, label, ph]) => addField(k, label, ph));
    const saveCurrent = () => {
      p.name = inputs.name.value.trim() || "Profil " + (active + 1);
      FIELDS.forEach(([k]) => { p[k] = inputs[k].value.trim(); });
      persist();
      refreshSelect();
    };
    const mk = (text, css, fn) => {
      const b = document.createElement("button");
      b.textContent = text;
      b.style.cssText = "padding:9px 12px;border-radius:8px;cursor:pointer;" + css;
      b.onclick = fn;
      return b;
    };
    const row = document.createElement("div");
    row.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin-top:16px";
    row.appendChild(mk("🗑️ Supprimer", "border:1px solid #e11;background:#fff;color:#e11", () => {
      if (!confirm("Supprimer ce profil ?")) return;
      profiles.splice(active, 1);
      active = 0;
      persist();
      refreshSelect();
      ov.remove();
    }));
    row.appendChild(mk("➕ Nouveau profil", "border:1px solid #166534;background:#fff;color:#166534", () => {
      saveCurrent();
      ov.remove();
      openSettings(true);
    }));
    row.appendChild(mk("Annuler", "border:1px solid #bbb;background:#fff", () => {
      if (created) { profiles.splice(active, 1); active = 0; persist(); refreshSelect(); }
      ov.remove();
    }));
    row.appendChild(mk("Enregistrer", "border:0;background:#166534;color:#fff", () => {
      saveCurrent();
      ov.remove();
      toast("✅ Profil enregistré: " + p.name + ". Ouvre le formulaire de réservation.");
    }));
    box.appendChild(row);
    ov.appendChild(box);
    ui.appendChild(ov);
  }

  let toastEl;
  function toast(msg) {
    if (toastEl) toastEl.remove();
    toastEl = document.createElement("div");
    toastEl.id = "pl-autofill-ui";
    toastEl.style.cssText = "position:fixed;left:14px;bottom:14px;z-index:2147483647;max-width:340px;white-space:pre-line;background:#111;color:#fff;padding:12px 14px;border-radius:12px;font:13px system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.35)";
    toastEl.textContent = msg;
    document.body.appendChild(toastEl);
    setTimeout(() => toastEl && toastEl.remove(), 14000);
  }

  // ───────── 5) Auto: quand le formulaire apparait ─────────
  let timer;
  new MutationObserver((muts) => {
    const real = muts.some((m) => Array.from(m.addedNodes).some((n) => n.nodeType === 1 && !(n.id === "pl-autofill-ui" || (n.closest && n.closest("#pl-autofill-ui")))));
    if (!real) return;
    clearTimeout(timer);
    timer = setTimeout(() => run(false), 500);
  }).observe(document.body, { childList: true, subtree: true });

  if (!profiles.length) toast("👋 Clique sur ⚙️ (en bas à droite) bach tkteb ma3loumatk, merra wa7da.");
  run(false);
})();
