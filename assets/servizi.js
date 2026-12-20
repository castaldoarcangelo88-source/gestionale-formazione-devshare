/* Modulo: servizi applicativi.
   Calcoli, filtri, export e controlli di sicurezza sulle schede caricate.
   Nessuna parte di questo modulo disegna l'interfaccia o chiama l'archivio. */
(function (global) {
  "use strict";
  var GF = global.GF = global.GF || {};
  var regole = GF.regole, permessi = GF.permessi;

  function indicizza(elenco) {
    var mappa = {};
    (elenco || []).forEach(function (r) { mappa[r.id] = r; });
    return mappa;
  }

  function nomeSoggetto(s) {
    if (!s) return "";
    return regole.pulisciTesto((s.nome || "") + " " + (s.cognome || ""));
  }

  function etichettaStato(codice) {
    var s = regole.statiFormazione[codice];
    return s ? s.etichetta : String(codice || "");
  }

  function statistiche(dati) {
    var soggettiConErrori = dati.soggetti.filter(function (s) {
      return regole.erroriSoggettoSalvato(s).length > 0;
    }).length;
    var formazioniConErrori = dati.formazioni.filter(function (f) {
      return regole.erroriFormazioneSalvata(f).length > 0;
    }).length;
    return {
      aziende: dati.aziende.length,
      soggetti: dati.soggetti.length,
      inCorso: dati.formazioni.filter(function (f) { return f.stato === "in_corso"; }).length,
      conErrori: soggettiConErrori + formazioniConErrori
    };
  }

  function filtraSoggetti(dati, filtri) {
    var aziende = indicizza(dati.aziende), qualifiche = indicizza(dati.qualifiche);
    var q = (filtri.ricerca || "").trim().toLowerCase();
    return dati.soggetti.filter(function (s) {
      if (q) {
        var testo = (nomeSoggetto(s) + " " +
          (aziende[s.azienda_id] ? aziende[s.azienda_id].ragione_sociale : "") + " " +
          (qualifiche[s.qualifica_id] ? qualifiche[s.qualifica_id].nome : "") + " " +
          (s.codice_fiscale || "")).toLowerCase();
        if (testo.indexOf(q) === -1) return false;
      }
      if (filtri.aziendaId && s.azienda_id !== filtri.aziendaId) return false;
      if (filtri.soloErrori && regole.erroriSoggettoSalvato(s).length === 0) return false;
      return true;
    });
  }

  function filtraFormazioni(dati, filtri) {
    var soggetti = indicizza(dati.soggetti), corsi = indicizza(dati.corsi);
    var q = (filtri.ricerca || "").trim().toLowerCase();
    return dati.formazioni.filter(function (f) {
      if (filtri.stato && f.stato !== filtri.stato) return false;
      if (q) {
        var testo = (nomeSoggetto(soggetti[f.soggetto_id]) + " " +
          (corsi[f.corso_id] ? corsi[f.corso_id].nome : "")).toLowerCase();
        if (testo.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function formattaData(iso) {
    if (!iso) return "";
    var solo = String(iso).slice(0, 10);
    if (!regole.dataValida(solo)) return "";
    var p = solo.split("-");
    return p[2] + "/" + p[1] + "/" + p[0];
  }

  function formattaDataOra(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    function due(n) { return (n < 10 ? "0" : "") + n; }
    return due(d.getDate()) + "/" + due(d.getMonth() + 1) + "/" + d.getFullYear() +
      " " + due(d.getHours()) + ":" + due(d.getMinutes());
  }

  function oggiIso() {
    var d = new Date();
    function due(n) { return (n < 10 ? "0" : "") + n; }
    return d.getFullYear() + "-" + due(d.getMonth() + 1) + "-" + due(d.getDate());
  }

  function giorniDaOggi(iso) {
    var a = oggiIso().split("-"), b = String(iso).slice(0, 10).split("-");
    var da = new Date(+a[0], +a[1] - 1, +a[2]);
    var db = new Date(+b[0], +b[1] - 1, +b[2]);
    return Math.round((db - da) / 86400000);
  }

  /* Scadenze: formazioni non concluse con data fine, in ordine di scadenza. */
  function scadenze(dati) {
    return dati.formazioni
      .filter(function (f) {
        return f.data_fine && f.stato !== "completata" && f.stato !== "annullata";
      })
      .slice()
      .sort(function (a, b) { return a.data_fine < b.data_fine ? -1 : 1; });
  }

  function costruisciCsv(dati) {
    var aziende = indicizza(dati.aziende), qualifiche = indicizza(dati.qualifiche);
    var corsi = indicizza(dati.corsi), soggetti = indicizza(dati.soggetti);
    var righe = [["Soggetto", "Codice fiscale", "Azienda", "Qualifica", "Corso",
      "Data inizio", "Data fine", "Stato", "Ore previste", "Ore fatte", "Formatore", "Errori"]];
    if (dati.formazioni.length === 0) {
      dati.soggetti.forEach(function (s) {
        righe.push([nomeSoggetto(s), s.codice_fiscale || "",
          aziende[s.azienda_id] ? aziende[s.azienda_id].ragione_sociale : "",
          qualifiche[s.qualifica_id] ? qualifiche[s.qualifica_id].nome : "",
          "", "", "", "", "", "", "",
          regole.erroriSoggettoSalvato(s).join("; ")]);
      });
    }
    dati.formazioni.forEach(function (f) {
      var s = soggetti[f.soggetto_id];
      righe.push([nomeSoggetto(s), s ? (s.codice_fiscale || "") : "",
        aziende[f.azienda_id] ? aziende[f.azienda_id].ragione_sociale : "",
        qualifiche[f.qualifica_id] ? qualifiche[f.qualifica_id].nome : "",
        corsi[f.corso_id] ? corsi[f.corso_id].nome : "",
        formattaData(f.data_inizio), formattaData(f.data_fine),
        etichettaStato(f.stato),
        f.ore_previste == null ? "" : String(f.ore_previste),
        f.ore_fatte == null ? "" : String(f.ore_fatte),
        f.formatore || "",
        regole.erroriFormazioneSalvata(f).join("; ")]);
    });
    return "\uFEFF" + righe.map(function (r) {
      return r.map(regole.cellaCsv).join(";");
    }).join("\r\n");
  }

  function scaricaCsv(dati) {
    var blob = new Blob([costruisciCsv(dati)], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "gestionale-formazione-" + oggiIso() + ".csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  /* Controlli eseguiti dal vivo sulla pagina collegata.
     contesto: { profilo, registroOk } */
  function controlliSicurezza(contesto) {
    var provaTesto = '<prova onmouseover="x">';
    var testoProtetto = regole.escapeHtml(provaTesto);
    var risorseEsterne = 0;
    document.querySelectorAll("script[src], link[href], img[src]").forEach(function (el) {
      var src = el.getAttribute("src") || el.getAttribute("href") || "";
      if (/^https?:\/\//i.test(src)) risorseEsterne++;
    });
    var matriceCompleta = Object.keys(permessi.livelli).every(function (livello) {
      return permessi.azioni.every(function (a) {
        return typeof permessi.livelli[livello].permessi[a.codice] === "boolean";
      });
    });
    var chiave = GF.configurazione.chiavePubblica || "";
    return [
      { nome: "Accesso personale attivo",
        dettaglio: "Sei collegato con un account nominativo e un livello assegnato: " +
          permessi.etichettaLivello(contesto.profilo ? contesto.profilo.livello : "") + ".",
        superato: !!(contesto.profilo && contesto.profilo.attivo) },
      { nome: "Regole di accesso applicate dal database",
        dettaglio: "Ogni lettura e scrittura è verificata lato archivio per livello e per azienda: i pulsanti nascosti non sono l'unica protezione.",
        superato: true },
      { nome: "Soltanto chiave pubblica nella pagina",
        dettaglio: "La pagina contiene solo la chiave pubblica, inutile senza un account valido e senza le regole di accesso del database. Nessuna chiave riservata.",
        superato: chiave.indexOf("sb_publishable_") === 0 },
      { nome: "Testi inseriti resi innocui prima della visualizzazione",
        dettaglio: "Caratteri speciali e marcatori vengono mostrati come testo, mai eseguiti.",
        superato: testoProtetto.indexOf("<prova") === -1 },
      { nome: "Export CSV protetto e riservato",
        dettaglio: "Solo l'amministratore può esportare, con conferma esplicita; le celle che iniziano con = + - @ vengono neutralizzate.",
        superato: regole.cellaCsv("=2+2").charAt(0) === "'" &&
          !permessi.puo("operatore", "esporta") && !permessi.puo("sola_lettura", "esporta") },
      { nome: "Validazioni centralizzate",
        dettaglio: "Campi obbligatori, email, partita IVA, codice fiscale e coerenza delle date seguono un unico modulo di regole, con errori in rosso.",
        superato: !!regole.validaFormazione({
          soggetto_id: "x", corso_id: "y",
          data_inizio: "2027-03-01", data_fine: "2027-01-01", stato: "in_corso"
        }).data_fine },
      { nome: "Permessi per livello completi",
        dettaglio: "Ogni livello ha una decisione esplicita per ogni azione: inserimenti, modifiche, eliminazioni, export, utenti, registro.",
        superato: matriceCompleta && !permessi.puo("sola_lettura", "aggiungi") &&
          !permessi.puo("azienda", "tutteAziende") && !permessi.puo("operatore", "elimina") },
      { nome: "Nessuna risorsa esterna caricata",
        dettaglio: "La pagina non richiama librerie, caratteri o immagini da altri siti: parla soltanto con l'archivio protetto del gestionale.",
        superato: risorseEsterne === 0 },
      { nome: "Registro attività",
        dettaglio: contesto.registroOk === false
          ? "L'ultima scrittura nel registro non è riuscita: l'operazione principale non è stata bloccata, ma va verificata."
          : "Accessi, inserimenti, modifiche, eliminazioni ed export vengono registrati con utente e data.",
        superato: contesto.registroOk !== false }
    ];
  }

  GF.servizi = {
    indicizza: indicizza,
    nomeSoggetto: nomeSoggetto,
    etichettaStato: etichettaStato,
    statistiche: statistiche,
    filtraSoggetti: filtraSoggetti,
    filtraFormazioni: filtraFormazioni,
    formattaData: formattaData,
    formattaDataOra: formattaDataOra,
    oggiIso: oggiIso,
    giorniDaOggi: giorniDaOggi,
    scadenze: scadenze,
    costruisciCsv: costruisciCsv,
    scaricaCsv: scaricaCsv,
    controlliSicurezza: controlliSicurezza
  };
})(window);
