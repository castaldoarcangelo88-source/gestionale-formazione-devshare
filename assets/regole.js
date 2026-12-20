/* Modulo: regole di validazione e protezione dei contenuti.
   Ogni testo inserito passa da qui prima di essere salvato, mostrato
   o esportato. Gli errori sono restituiti per campo, da mostrare in rosso. */
(function (global) {
  "use strict";
  var GF = global.GF = global.GF || {};

  /* Stati formazione: codice salvato nel database -> etichetta e stile. */
  var STATI_FORMAZIONE = {
    "da_iniziare": { etichetta: "Da iniziare", classe: "dainiziare" },
    "in_corso":    { etichetta: "In corso",    classe: "incorso" },
    "completata":  { etichetta: "Completata",  classe: "completata" },
    "sospesa":     { etichetta: "Sospesa",     classe: "sospesa" },
    "annullata":   { etichetta: "Annullata",   classe: "sospesa" }
  };

  function pulisciTesto(valore, limite) {
    var testo = String(valore == null ? "" : valore)
      .replace(/[\u0000-\u001F\u007F]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return limite ? testo.slice(0, limite) : testo;
  }

  function escapeHtml(valore) {
    return String(valore == null ? "" : valore)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function dataValida(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return false;
    var p = iso.split("-"), d = new Date(+p[0], +p[1] - 1, +p[2]);
    return d.getFullYear() === +p[0] && d.getMonth() === +p[1] - 1 && d.getDate() === +p[2];
  }

  function emailValida(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email || "");
  }

  function numeroValido(valore) {
    if (valore === "" || valore == null) return true;
    var n = Number(String(valore).replace(",", "."));
    return isFinite(n) && n >= 0;
  }

  /* Requisiti della nuova password scelta in autonomia dall'utente. */
  function requisitiPassword(password) {
    var testo = String(password || "");
    return {
      lunghezza: testo.length >= 10,
      maiuscola: /[A-ZÀ-ÖØ-Þ]/.test(testo),
      minuscola: /[a-zà-öø-ÿ]/.test(testo),
      numero: /\d/.test(testo),
      speciale: /[^A-Za-zÀ-ÖØ-öø-ÿ0-9\s]/.test(testo)
    };
  }

  function validaNuovaPassword(password, conferma) {
    var e = {};
    var testo = String(password || "");
    if (!testo) {
      e.nuova_password = "Inserisci la nuova password.";
    } else if (testo.length > 72) {
      e.nuova_password = "La password può avere al massimo 72 caratteri.";
    } else {
      var r = requisitiPassword(testo);
      var mancanti = [];
      if (!r.lunghezza) mancanti.push("almeno 10 caratteri");
      if (!r.maiuscola) mancanti.push("una lettera maiuscola");
      if (!r.minuscola) mancanti.push("una lettera minuscola");
      if (!r.numero) mancanti.push("un numero");
      if (!r.speciale) mancanti.push("un carattere speciale");
      if (mancanti.length)
        e.nuova_password = "La password deve contenere " + mancanti.join(", ") + ".";
    }
    if (!conferma) e.conferma_password = "Ripeti la nuova password.";
    else if (conferma !== testo)
      e.conferma_password = "Le due password non coincidono. Controllale e riprova.";
    return e;
  }

  function numero(valore) {
    if (valore === "" || valore == null) return null;
    var n = Number(String(valore).replace(",", "."));
    return isFinite(n) ? n : null;
  }

  /* Validatori per scheda: restituiscono { campo: messaggio }.
     Oggetto vuoto = scheda valida. */
  function validaAzienda(d) {
    var e = {};
    if (!pulisciTesto(d.ragione_sociale)) e.ragione_sociale = "Ragione sociale obbligatoria.";
    if (d.piva && !/^\d{11}$/.test(pulisciTesto(d.piva).replace(/\s/g, "")))
      e.piva = "La partita IVA deve avere 11 cifre.";
    if (d.email && !emailValida(pulisciTesto(d.email)))
      e.email = "Indirizzo email non valido.";
    return e;
  }

  function validaQualifica(d) {
    var e = {};
    if (!pulisciTesto(d.nome)) e.nome = "Nome qualifica obbligatorio.";
    return e;
  }

  function validaCorso(d) {
    var e = {};
    if (!pulisciTesto(d.nome)) e.nome = "Nome corso obbligatorio.";
    if (!numeroValido(d.ore_previste)) e.ore_previste = "Le ore previste devono essere un numero maggiore o uguale a zero.";
    return e;
  }

  function validaSoggetto(d) {
    var e = {};
    if (!pulisciTesto(d.nome)) e.nome = "Nome obbligatorio.";
    if (!pulisciTesto(d.cognome)) e.cognome = "Cognome obbligatorio.";
    if (!d.azienda_id) e.azienda_id = "Azienda obbligatoria: ogni soggetto deve appartenere a un'azienda.";
    if (!d.qualifica_id) e.qualifica_id = "Qualifica obbligatoria.";
    if (d.codice_fiscale && !/^[A-Za-z0-9]{16}$/.test(pulisciTesto(d.codice_fiscale)))
      e.codice_fiscale = "Il codice fiscale deve avere 16 caratteri.";
    if (d.email && !emailValida(pulisciTesto(d.email)))
      e.email = "Indirizzo email non valido.";
    return e;
  }

  function validaFormazione(d) {
    var e = {};
    if (!d.soggetto_id) e.soggetto_id = "Soggetto obbligatorio.";
    if (!d.corso_id) e.corso_id = "Corso obbligatorio.";
    if (!d.data_inizio) e.data_inizio = "Data inizio obbligatoria.";
    else if (!dataValida(d.data_inizio)) e.data_inizio = "Data inizio non valida.";
    if (!d.data_fine) e.data_fine = "Data fine obbligatoria.";
    else if (!dataValida(d.data_fine)) e.data_fine = "Data fine non valida.";
    if (!e.data_inizio && !e.data_fine && d.data_fine < d.data_inizio)
      e.data_fine = "La data fine è prima della data inizio.";
    if (!numeroValido(d.ore_previste)) e.ore_previste = "Le ore previste devono essere un numero maggiore o uguale a zero.";
    if (d.stato && !STATI_FORMAZIONE[d.stato]) e.stato = "Stato formazione non valido.";
    return e;
  }

  /* Errori di completezza su schede già salvate (dati mancanti o incoerenti),
     da segnalare in rosso negli elenchi. */
  function erroriSoggettoSalvato(s) {
    var errori = [];
    if (!s.azienda_id) errori.push("Azienda mancante");
    if (!s.qualifica_id) errori.push("Qualifica mancante");
    return errori;
  }

  function erroriFormazioneSalvata(f) {
    var errori = [];
    if (!f.corso_id) errori.push("Corso mancante");
    if (!f.azienda_id) errori.push("Azienda mancante");
    if (!f.data_inizio || !f.data_fine) errori.push("Periodo di formazione incompleto");
    else if (f.data_fine < f.data_inizio) errori.push("Data fine prima della data inizio");
    if (!STATI_FORMAZIONE[f.stato]) errori.push("Stato non valido");
    return errori;
  }

  /* Protezione export: una cella che inizia con = + - @ viene neutralizzata
     anteponendo un apostrofo, così il foglio di calcolo la tratta come testo. */
  function cellaCsv(valore) {
    var testo = String(valore == null ? "" : valore);
    if (/^[=+\-@\t\r]/.test(testo)) testo = "'" + testo;
    if (/[;"\n\r]/.test(testo)) testo = '"' + testo.replace(/"/g, '""') + '"';
    return testo;
  }

  GF.regole = {
    statiFormazione: STATI_FORMAZIONE,
    pulisciTesto: pulisciTesto,
    escapeHtml: escapeHtml,
    dataValida: dataValida,
    emailValida: emailValida,
    requisitiPassword: requisitiPassword,
    validaNuovaPassword: validaNuovaPassword,
    numero: numero,
    validaAzienda: validaAzienda,
    validaQualifica: validaQualifica,
    validaCorso: validaCorso,
    validaSoggetto: validaSoggetto,
    validaFormazione: validaFormazione,
    erroriSoggettoSalvato: erroriSoggettoSalvato,
    erroriFormazioneSalvata: erroriFormazioneSalvata,
    cellaCsv: cellaCsv
  };
})(window);
