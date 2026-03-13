/* ===================================================
   Gestione Corrispettivi — app.js
   =================================================== */

const fmt = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
const fmtN = (n) => fmt.format(n ?? 0);

// ---- Toast ----
function toast(msg, type = '') {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.className = 'show ' + type;
  clearTimeout(el._t);
  el._t = setTimeout(() => el.className = '', 3200);
}

// ---- API helpers ----
async function api(path, opts = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  return res.json();
}

// ---- Format date Italian ----
function fmtDate(d) {
  if (!d) return '';
  const [y, m, g] = d.split('-');
  return `${g}/${m}/${y}`;
}

/* ===================================================
   PAGINA PRINCIPALE — Registrazione vendita + totali
   =================================================== */
function initCassa() {
  let giornataChiusa = false;

  const form = document.getElementById('form-vendita');
  const metodoRadios = form.querySelectorAll('input[name=metodo]');
  const contantiRow = document.getElementById('contanti-row');
  const totaliSection = document.getElementById('totali-section');
  const tabellaBody = document.getElementById('vendite-tbody');
  const chiudiBtn = document.getElementById('btn-chiudi');

  // Aggiorna visibilità campo contanti per MISTO
  metodoRadios.forEach(r => r.addEventListener('change', () => {
    contantiRow.style.display = r.value === 'MISTO' && r.checked ? 'grid' : 'none';
    // reset
    if (r.value !== 'MISTO') document.getElementById('importo_contanti').value = '';
  }));

  async function aggiornaTotali() {
    const data = await api('/api/totali');
    giornataChiusa = data.chiusa;

    // Banner chiusura
    let banner = document.getElementById('banner-chiusa');
    if (data.chiusa) {
      if (!banner) {
        banner = document.createElement('div');
        banner.id = 'banner-chiusa';
        banner.className = 'giornata-chiusa-banner';
        banner.innerHTML = `<span class="icon">🔒</span>
          <div>Giornata chiusa alle <strong>${data.chiusa_alle}</strong> — Totale: <strong>${fmtN(data.totale)}</strong></div>`;
        document.querySelector('main').prepend(banner);
      }
      form.querySelectorAll('input,select,textarea,button[type=submit]')
        .forEach(el => el.disabled = true);
      chiudiBtn.disabled = true;
    } else {
      if (banner) banner.remove();
      form.querySelectorAll('input,select,textarea,button[type=submit]')
        .forEach(el => el.disabled = false);
      chiudiBtn.disabled = data.n_operazioni === 0;
    }

    // Totali box
    totaliSection.querySelector('.tot-totale .value').textContent   = fmtN(data.totale);
    totaliSection.querySelector('.tot-contanti .value').textContent = fmtN(data.totale_contanti);
    totaliSection.querySelector('.tot-pos .value').textContent      = fmtN(data.totale_pos);
    totaliSection.querySelector('.tot-iva .value').textContent      = fmtN(data.totale_iva);
    totaliSection.querySelector('.tot-imponibile .value').textContent = fmtN(data.totale_imponibile);
    totaliSection.querySelector('.tot-nop .value').textContent      = data.n_operazioni;
  }

  async function caricaVendite() {
    const vendite = await api('/api/vendite');
    tabellaBody.innerHTML = '';
    vendite.forEach(v => {
      const tr = document.createElement('tr');
      const imp_lordo = fmtN(v.importo);
      const metodo_badge = `<span class="badge badge-${v.metodo.toLowerCase()}">${v.metodo}</span>`;
      const imp_imp = fmtN(v.importo / (1 + v.iva_rate / 100));
      tr.innerHTML = `
        <td>${v.ora}</td>
        <td>${v.descrizione || '<span style="color:var(--muted)">—</span>'}</td>
        <td style="text-align:right;font-weight:700">${imp_lordo}</td>
        <td>${v.iva_rate}%</td>
        <td style="text-align:right;color:var(--muted)">${imp_imp}</td>
        <td>${metodo_badge}</td>
        <td>${v.importo_contanti > 0 ? fmtN(v.importo_contanti) : ''}</td>
        <td>${v.importo_pos > 0 ? fmtN(v.importo_pos) : ''}</td>
        <td>${v.note || ''}</td>
        <td class="no-print">
          <button class="btn btn-danger btn-sm" onclick="eliminaVendita(${v.id})">✕</button>
        </td>`;
      tabellaBody.appendChild(tr);
    });
  }

  window.eliminaVendita = async (id) => {
    if (!confirm('Eliminare questa vendita?')) return;
    const res = await api(`/api/vendite/${id}`, { method: 'DELETE' });
    if (res.error) { toast(res.error, 'error'); return; }
    toast('Vendita eliminata', 'success');
    caricaVendite();
    aggiornaTotali();
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    data.importo = parseFloat(data.importo);
    if (isNaN(data.importo) || data.importo <= 0) {
      toast('Inserire un importo valido', 'error'); return;
    }
    if (data.metodo === 'MISTO') {
      data.importo_contanti = parseFloat(data.importo_contanti || 0);
      if (data.importo_contanti > data.importo) {
        toast('Contanti non può superare il totale', 'error'); return;
      }
    }
    const res = await api('/api/vendite', { method: 'POST', body: JSON.stringify(data) });
    if (res.error) { toast(res.error, 'error'); return; }
    toast('Vendita registrata ✓', 'success');
    form.reset();
    // reset radio style
    contantiRow.style.display = 'none';
    caricaVendite();
    aggiornaTotali();
  });

  // Chiusura giornaliera
  chiudiBtn.addEventListener('click', async () => {
    if (!confirm('Eseguire la chiusura del giorno?\nQuesta operazione è IRREVERSIBILE.')) return;
    const res = await api('/api/chiudi', { method: 'POST', body: JSON.stringify({}) });
    if (res.error) { toast(res.error, 'error'); return; }
    toast('Chiusura giornata completata ✓', 'success');
    aggiornaTotali();
    caricaVendite();
  });

  // Init
  aggiornaTotali();
  caricaVendite();
}

/* ===================================================
   PAGINA STORICO
   =================================================== */
function initStorico() {
  const lista = document.getElementById('lista-chiusure');
  const filtroMese = document.getElementById('filtro-mese');
  const riepilogoBody = document.getElementById('riepilogo-tbody');
  const modalOverlay = document.getElementById('modal-dettaglio');
  const modalContent = document.getElementById('modal-content');

  // Imposta mese corrente
  const oggi = new Date();
  filtroMese.value = oggi.toISOString().slice(0, 7);

  async function caricaStorico() {
    const mese = filtroMese.value;
    const chiusure = await api(`/api/chiusure?mese=${mese}`);
    lista.innerHTML = '';
    if (chiusure.length === 0) {
      lista.innerHTML = '<p style="padding:1rem;color:var(--muted)">Nessuna chiusura per il periodo selezionato.</p>';
      return;
    }
    chiusure.forEach(c => {
      const div = document.createElement('div');
      div.className = 'storico-row';
      div.innerHTML = `
        <div class="data">${fmtDate(c.data)}</div>
        <div class="amounts">
          <span>Totale: <strong>${fmtN(c.totale)}</strong></span>
          <span>🪙 Contanti: <strong>${fmtN(c.totale_contanti)}</strong></span>
          <span>💳 POS: <strong>${fmtN(c.totale_pos)}</strong></span>
          <span>IVA: <strong>${fmtN(c.totale_iva)}</strong></span>
          <span style="font-size:.8rem;color:var(--muted)">${c.n_operazioni} op.</span>
        </div>
        <button class="btn btn-outline btn-sm no-print" onclick="apriDettaglio('${c.data}')">
          📄 Dettaglio
        </button>`;
      lista.appendChild(div);
    });
  }

  async function caricaRiepilogoMensile() {
    const anno = filtroMese.value.slice(0, 4);
    const rows = await api(`/api/riepilogo_mensile?anno=${anno}`);
    riepilogoBody.innerHTML = '';
    rows.forEach(r => {
      const [y, m] = r.mese.split('-');
      const nomeM = new Date(y, m - 1).toLocaleString('it-IT', { month: 'long', year: 'numeric' });
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${nomeM}</strong></td>
        <td style="text-align:right">${r.giorni}</td>
        <td style="text-align:right;font-weight:700">${fmtN(r.totale)}</td>
        <td style="text-align:right">${fmtN(r.contanti)}</td>
        <td style="text-align:right">${fmtN(r.pos)}</td>
        <td style="text-align:right">${fmtN(r.imponibile)}</td>
        <td style="text-align:right">${fmtN(r.iva)}</td>`;
      riepilogoBody.appendChild(tr);
    });
  }

  window.apriDettaglio = async (data) => {
    const det = await api(`/api/chiusure/${data}`);
    if (det.error) { toast(det.error, 'error'); return; }
    const c = det.chiusura;
    const imp = det.impostazioni;

    let righeVendite = det.vendite.map(v => `
      <tr>
        <td>${v.ora}</td>
        <td>${v.descrizione || '—'}</td>
        <td style="text-align:right">${fmtN(v.importo)}</td>
        <td>${v.iva_rate}%</td>
        <td><span class="badge badge-${v.metodo.toLowerCase()}">${v.metodo}</span></td>
        <td style="text-align:right">${v.importo_contanti > 0 ? fmtN(v.importo_contanti) : ''}</td>
        <td style="text-align:right">${v.importo_pos > 0 ? fmtN(v.importo_pos) : ''}</td>
      </tr>`).join('');

    modalContent.innerHTML = `
      <div style="text-align:center;margin-bottom:1rem;padding-bottom:1rem;border-bottom:2px solid var(--border)">
        <div style="font-weight:700;font-size:1.1rem">${imp.ragione_sociale}</div>
        <div style="color:var(--muted);font-size:.85rem">${imp.indirizzo}</div>
        <div style="color:var(--muted);font-size:.85rem">P.IVA ${imp.partita_iva}</div>
      </div>
      <div style="text-align:center;font-weight:700;margin-bottom:1rem">
        PROSPETTO CORRISPETTIVI — ${fmtDate(c.data)}
      </div>
      <div class="table-wrap" style="margin-bottom:1rem">
        <table>
          <thead><tr>
            <th>Ora</th><th>Descrizione</th><th>Lordo</th><th>IVA%</th>
            <th>Metodo</th><th>Contanti</th><th>POS</th>
          </tr></thead>
          <tbody>${righeVendite}</tbody>
        </table>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.5rem;margin-top:1rem;border-top:2px solid var(--border);padding-top:1rem">
        <div>Operazioni: <strong>${c.n_operazioni}</strong></div>
        <div>Chiusura: <strong>${c.chiuso_alle}</strong></div>
        <div>Imponibile: <strong>${fmtN(c.totale_imponibile)}</strong></div>
        <div>IVA: <strong>${fmtN(c.totale_iva)}</strong></div>
        <div>🪙 Contanti: <strong>${fmtN(c.totale_contanti)}</strong></div>
        <div>💳 POS: <strong>${fmtN(c.totale_pos)}</strong></div>
      </div>
      <div style="text-align:center;margin-top:1rem;padding:.75rem;background:var(--primary);color:#fff;border-radius:8px;font-size:1.3rem;font-weight:700">
        TOTALE: ${fmtN(c.totale)}
      </div>
      ${c.note ? `<div style="margin-top:.75rem;color:var(--muted);font-size:.85rem">Note: ${c.note}</div>` : ''}
      <div style="margin-top:1rem;text-align:right">
        <button class="btn btn-outline btn-sm no-print" onclick="window.print()">🖨 Stampa</button>
      </div>`;

    modalOverlay.classList.add('open');
  };

  document.getElementById('modal-close').addEventListener('click', () => {
    modalOverlay.classList.remove('open');
  });
  modalOverlay.addEventListener('click', (e) => {
    if (e.target === modalOverlay) modalOverlay.classList.remove('open');
  });

  filtroMese.addEventListener('change', () => { caricaStorico(); caricaRiepilogoMensile(); });

  caricaStorico();
  caricaRiepilogoMensile();
}

/* ===================================================
   PAGINA IMPOSTAZIONI
   =================================================== */
function initImpostazioni() {
  const form = document.getElementById('form-impostazioni');

  async function carica() {
    const imp = await api('/api/impostazioni');
    Object.keys(imp).forEach(k => {
      const el = form.elements[k];
      if (el) el.value = imp[k];
    });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const res = await api('/api/impostazioni', { method: 'POST', body: JSON.stringify(data) });
    if (res.ok) toast('Impostazioni salvate ✓', 'success');
    else toast('Errore nel salvataggio', 'error');
  });

  carica();
}
