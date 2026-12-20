/* Modulo: interfaccia.
   Disegna schermate, schede, elenchi e finestre a partire dai dati caricati.
   Nessuna chiamata all'archivio: riceve già soltanto ciò che il livello
   collegato può vedere e fare. Ogni testo proveniente dai dati viene
   reso innocuo prima della stampa. */
(function (global) {
  "use strict";
  var GF = global.GF = global.GF || {};
  var regole = GF.regole, permessi = GF.permessi, servizi = GF.servizi;
  var esc = regole.escapeHtml;

  function el(id) { return document.getElementById(id); }

  function pillStato(codice) {
    var s = regole.statiFormazione[codice];
    if (!s) return '<span class="pill sospesa">' + esc(codice) + "</span>";
    return '<span class="pill ' + s.classe + '">' + esc(s.etichetta) + "</span>";
  }

  function vuoto(titolo, testo, azioneHtml) {
    return '<div class="empty"><strong>' + esc(titolo) + "</strong>" + esc(testo) +
      (azioneHtml ? '<div class="empty-azione">' + azioneHtml + "</div>" : "") + "</div>";
  }

  function boxErrori(errori) {
    if (!errori.length) return "";
    return '<div class="error-box"><strong>Da correggere</strong><ul>' +
      errori.map(function (e) { return "<li>" + esc(e) + "</li>"; }).join("") +
      "</ul></div>";
  }

  function bottoneNuovo(tipo, etichetta) {
    return '<button class="btn-azione" type="button" data-nuovo="' + tipo + '">+ ' +
      esc(etichetta) + "</button>";
  }

  function bottoneElimina(tipo, id, nome) {
    return '<button class="btn-elimina" type="button" data-elimina="' + tipo +
      '" data-id="' + esc(id) + '" data-nome="' + esc(nome) + '">Elimina</button>';
  }

  /* Iniziali reali dal profilo: nome e cognome, altrimenti prime lettere
     del nome o dell'email. Senza lettere utili restituisce vuoto e
     l'avatar mostra l'icona utente, mai un trattino. */
  function iniziali(nome, email) {
    var parti = String(nome || "").split(/[^A-Za-zÀ-ÖØ-öø-ÿ]+/).filter(Boolean);
    if (parti.length >= 2) return (parti[0][0] + parti[parti.length - 1][0]).toUpperCase();
    if (parti.length === 1) return parti[0].slice(0, 2).toUpperCase();
    var lettere = String(email || "").split("@")[0].replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, "");
    return lettere.slice(0, 2).toUpperCase();
  }

  function disegnaAvatar(elemento, ini) {
    if (ini) elemento.textContent = ini;
    else elemento.innerHTML = '<svg aria-hidden="true"><use href="#i-utente"/></svg>';
  }

  /* ---------- Menu profilo e saluto ---------- */
  function renderUtente(profilo, nomeAzienda) {
    el("utente-nome").textContent = profilo.nome || profilo.email;
    el("utente-email").textContent = profilo.email;
    var ini = iniziali(profilo.nome, profilo.email);
    disegnaAvatar(el("utente-iniziali"), ini);
    disegnaAvatar(el("utente-iniziali-grandi"), ini);
    el("btn-profilo").setAttribute("aria-label",
      "Apri il menu profilo di " + (profilo.nome || profilo.email));
    var primoNome = String(profilo.nome || "").trim().split(/\s+/)[0];
    el("dashboard-saluto").textContent = primoNome ? "Ciao, " + primoNome : "Dashboard";
    el("utente-livello").textContent = permessi.etichettaLivello(profilo.livello);
    var azienda = el("utente-azienda");
    if (nomeAzienda) {
      azienda.textContent = nomeAzienda;
      azienda.hidden = false;
    } else {
      azienda.hidden = true;
    }
    el("utente-permessi").innerHTML = permessi.azioni.map(function (a) {
      var ok = permessi.puo(profilo.livello, a.codice);
      return '<span class="perm-chip ' + (ok ? "ok" : "no") + '">' +
        (ok ? "✓ " : "— ") + esc(a.etichetta) + "</span>";
    }).join("");
    el("livello-descrizione").textContent =
      permessi.livelli[profilo.livello] ? permessi.livelli[profilo.livello].descrizione : "";
  }

  /* ---------- Dashboard ---------- */
  function renderDashboard(stato) {
    var dati = stato.dati, stats = servizi.statistiche(dati);
    el("kpi-aziende").textContent = stats.aziende;
    el("kpi-soggetti").textContent = stats.soggetti;
    el("kpi-incorso").textContent = stats.inCorso;
    el("kpi-errori").textContent = stats.conErrori;
    el("count-aziende").textContent = stats.aziende;
    el("count-soggetti").textContent = stats.soggetti;
    el("count-aziende-laterale").textContent = stats.aziende;
    el("count-soggetti-laterale").textContent = stats.soggetti;
    el("dashboard-data").textContent = servizi.formattaData(servizi.oggiIso());

    var azioni = el("azioni-rapide");
    if (permessi.puo(stato.profilo.livello, "aggiungi")) {
      azioni.hidden = false;
      el("azioni-rapide-bottoni").innerHTML =
        bottoneNuovo("azienda", "Azienda") +
        bottoneNuovo("soggetto", "Soggetto") +
        bottoneNuovo("formazione", "Formazione");
    } else {
      azioni.hidden = true;
    }

    /* Scadenze prossime: prime quattro in ordine di data fine. */
    var prossime = servizi.scadenze(dati).slice(0, 4);
    var corsi = servizi.indicizza(dati.corsi);
    var soggettiIdx = servizi.indicizza(dati.soggetti);
    el("dashboard-scadenze").innerHTML = prossime.length
      ? prossime.map(function (f) {
          var giorni = servizi.giorniDaOggi(f.data_fine);
          var classe = giorni < 0 ? "overdue" : (giorni <= 14 ? "soon" : "ok");
          var testo = giorni < 0
            ? "Scaduta da " + Math.abs(giorni) + (Math.abs(giorni) === 1 ? " giorno" : " giorni")
            : giorni === 0 ? "Scade oggi"
            : "Tra " + giorni + (giorni === 1 ? " giorno" : " giorni");
          return '<div class="row-item"><div class="row-main"><strong>' +
            esc(servizi.nomeSoggetto(soggettiIdx[f.soggetto_id]) || "Soggetto") +
            '</strong><div class="meta">' +
            esc(corsi[f.corso_id] ? corsi[f.corso_id].nome : "Corso") +
            " · fine " + esc(servizi.formattaData(f.data_fine)) + "</div></div>" +
            '<span class="due ' + classe + '">' + esc(testo) + "</span></div>";
        }).join("")
      : vuoto("Nessuna scadenza in vista",
          "Le formazioni con una data fine compariranno qui.");

    /* Attività recente: soltanto quando il registro è visibile al livello. */
    var recente = el("attivita-recente");
    if (dati.registro && dati.registro.length) {
      var profili = servizi.indicizza(dati.profili);
      recente.hidden = false;
      el("attivita-recente-list").innerHTML = dati.registro.slice(0, 5).map(function (r) {
        var chi = profili[r.utente_id] ? profili[r.utente_id].nome : "Utente";
        return '<div class="log-item"><span class="log-ora">' +
          esc(servizi.formattaDataOra(r.creato_il)) + "</span><div><strong>" +
          esc(r.azione) + "</strong> · " + esc(r.entita) +
          "<p>" + esc(chi) + "</p></div></div>";
      }).join("");
    } else {
      recente.hidden = true;
    }

    var soggetti = servizi.indicizza(dati.soggetti);
    var righe = [];
    dati.soggetti.forEach(function (s) {
      var errori = regole.erroriSoggettoSalvato(s);
      if (errori.length) righe.push({ titolo: servizi.nomeSoggetto(s), tipo: "Soggetto", errori: errori });
    });
    dati.formazioni.forEach(function (f) {
      var errori = regole.erroriFormazioneSalvata(f);
      if (errori.length) {
        righe.push({
          titolo: servizi.nomeSoggetto(soggetti[f.soggetto_id]) || "Formazione",
          tipo: "Formazione", errori: errori
        });
      }
    });
    var contenitore = el("da-controllare");
    if (!righe.length) {
      contenitore.innerHTML = dati.soggetti.length === 0 && dati.formazioni.length === 0
        ? vuoto("Archivio ancora vuoto",
            permessi.puo(stato.profilo.livello, "aggiungi")
              ? "Inizia inserendo la prima azienda, poi qualifiche, corsi, soggetti e formazioni."
              : "Non ci sono ancora schede da consultare.",
            permessi.puo(stato.profilo.livello, "aggiungi")
              ? bottoneNuovo("azienda", "Inserisci la prima azienda") : "")
        : vuoto("Nessuna scheda da correggere",
            "Tutte le schede visibili hanno azienda, qualifica, corso e periodo completi.");
      return;
    }
    contenitore.innerHTML = righe.slice(0, 12).map(function (r) {
      return '<div class="row-item has-errors"><div class="row-main"><strong>' +
        esc(r.titolo) + '</strong><div class="meta">' + esc(r.tipo) + "</div></div>" +
        '<div class="row-err">' + esc(r.errori.join(" · ")) + "</div></div>";
    }).join("");
  }

  /* ---------- Aziende ---------- */
  function renderAziende(stato) {
    var dati = stato.dati;
    var puoAggiungere = permessi.puo(stato.profilo.livello, "aggiungi");
    var puoEliminare = permessi.puo(stato.profilo.livello, "elimina");
    el("aziende-azioni").innerHTML = puoAggiungere ? bottoneNuovo("azienda", "Nuova azienda") : "";
    var griglia = el("aziende-grid");
    if (!dati.aziende.length) {
      griglia.innerHTML = vuoto("Nessuna azienda presente",
        puoAggiungere ? "Inserisci la prima azienda cliente per iniziare a registrare soggetti e formazioni."
                      : "Non ci sono aziende visibili con il tuo livello di accesso.",
        puoAggiungere ? bottoneNuovo("azienda", "Nuova azienda") : "");
      return;
    }
    griglia.innerHTML = dati.aziende.map(function (a) {
      var soggetti = dati.soggetti.filter(function (s) { return s.azienda_id === a.id; });
      var inCorso = dati.formazioni.filter(function (f) {
        return f.azienda_id === a.id && f.stato === "in_corso";
      }).length;
      var errori = soggetti.filter(function (s) {
        return regole.erroriSoggettoSalvato(s).length > 0;
      }).length + dati.formazioni.filter(function (f) {
        return f.azienda_id === a.id && regole.erroriFormazioneSalvata(f).length > 0;
      }).length;
      var contatti = [a.referente, a.email, a.telefono].filter(Boolean).join(" · ");
      return '<article class="azienda-card"><h3>' + esc(a.ragione_sociale) + "</h3>" +
        '<p class="settore">' + esc(contatti || "Contatti non inseriti") +
        (a.piva ? "<br>P. IVA " + esc(a.piva) : "") + "</p>" +
        '<div class="mini-stats"><div><span class="n">' + soggetti.length +
        '</span><span class="l">Soggetti</span></div><div><span class="n">' + inCorso +
        '</span><span class="l">In corso</span></div><div><span class="n' +
        (errori ? " err-n" : "") + '">' + errori +
        '</span><span class="l">Errori</span></div></div>' +
        '<button class="link-btn" type="button" data-vedi-azienda="' + esc(a.id) +
        '">Vedi i soggetti</button>' +
        (puoEliminare ? bottoneElimina("azienda", a.id, a.ragione_sociale) : "") +
        "</article>";
    }).join("");
  }

  /* ---------- Soggetti ---------- */
  function renderFiltroAziende(stato) {
    var select = el("f-azienda");
    var valore = select.value;
    select.innerHTML = '<option value="">Tutte le aziende visibili</option>' +
      stato.dati.aziende.map(function (a) {
        return '<option value="' + esc(a.id) + '">' + esc(a.ragione_sociale) + "</option>";
      }).join("");
    select.value = valore;
  }

  function renderSoggetti(stato, filtrati) {
    var dati = stato.dati;
    var aziende = servizi.indicizza(dati.aziende);
    var qualifiche = servizi.indicizza(dati.qualifiche);
    var puoAggiungere = permessi.puo(stato.profilo.livello, "aggiungi");
    var puoEliminare = permessi.puo(stato.profilo.livello, "elimina");
    el("soggetti-azioni").innerHTML = puoAggiungere ? bottoneNuovo("soggetto", "Nuovo soggetto") : "";
    el("results-count").textContent = filtrati.length === 1
      ? "1 soggetto trovato" : filtrati.length + " soggetti trovati";
    var lista = el("soggetti-list");
    if (!filtrati.length) {
      lista.innerHTML = vuoto(
        dati.soggetti.length ? "Nessun soggetto con questi filtri" : "Nessun soggetto presente",
        dati.soggetti.length ? "Prova a cambiare ricerca o filtri."
          : (puoAggiungere ? "Inserisci il primo soggetto in formazione."
                           : "Non ci sono soggetti visibili con il tuo livello di accesso."),
        (!dati.soggetti.length && puoAggiungere) ? bottoneNuovo("soggetto", "Nuovo soggetto") : "");
      return;
    }
    lista.innerHTML = filtrati.map(function (s) {
      var errori = regole.erroriSoggettoSalvato(s);
      var formazioni = dati.formazioni.filter(function (f) { return f.soggetto_id === s.id; });
      var inCorso = formazioni.filter(function (f) { return f.stato === "in_corso"; }).length;
      var azienda = aziende[s.azienda_id];
      var qualifica = qualifiche[s.qualifica_id];
      return '<article class="subject' + (errori.length ? " has-errors" : "") + '">' +
        '<div class="subject-head"><div><h3>' + esc(servizi.nomeSoggetto(s)) + "</h3>" +
        '<p class="azienda' + (azienda ? "" : " missing") + '">' +
        esc(azienda ? azienda.ragione_sociale : "Azienda mancante") + "</p></div>" +
        (inCorso ? '<span class="pill incorso">In formazione</span>' : "") + "</div>" +
        '<dl class="fields">' +
        "<dt>Qualifica</dt><dd" + (qualifica ? "" : ' class="missing"') + ">" +
          esc(qualifica ? qualifica.nome : "Mancante") + "</dd>" +
        (s.codice_fiscale ? "<dt>Codice fiscale</dt><dd>" + esc(s.codice_fiscale) + "</dd>" : "") +
        (s.email ? "<dt>Email</dt><dd>" + esc(s.email) + "</dd>" : "") +
        (s.telefono ? "<dt>Telefono</dt><dd>" + esc(s.telefono) + "</dd>" : "") +
        "<dt>Formazioni</dt><dd>" + formazioni.length +
          (inCorso ? " (" + inCorso + " in corso)" : "") + "</dd>" +
        "</dl>" + boxErrori(errori) +
        (puoAggiungere
          ? '<button class="link-btn" type="button" data-nuova-formazione-per="' + esc(s.id) +
            '">+ Nuova formazione per questo soggetto</button>' : "") +
        (puoEliminare ? bottoneElimina("soggetto", s.id, servizi.nomeSoggetto(s)) : "") +
        "</article>";
    }).join("");
  }

  /* ---------- Formazioni e scadenze ---------- */
  function rigaFormazione(stato, f, conScadenza) {
    var dati = stato.dati;
    var soggetti = servizi.indicizza(dati.soggetti);
    var aziende = servizi.indicizza(dati.aziende);
    var corsi = servizi.indicizza(dati.corsi);
    var qualifiche = servizi.indicizza(dati.qualifiche);
    var errori = regole.erroriFormazioneSalvata(f);
    var soggetto = soggetti[f.soggetto_id];
    var periodo = (f.data_inizio || f.data_fine)
      ? servizi.formattaData(f.data_inizio) + " → " + servizi.formattaData(f.data_fine)
      : "Periodo mancante";
    var meta = [
      corsi[f.corso_id] ? corsi[f.corso_id].nome : "Corso mancante",
      aziende[f.azienda_id] ? aziende[f.azienda_id].ragione_sociale : "",
      qualifiche[f.qualifica_id] ? qualifiche[f.qualifica_id].nome : "",
      f.formatore ? "Formatore: " + f.formatore : "",
      f.ore_previste != null ? "Ore: " + (f.ore_fatte || 0) + " / " + f.ore_previste : ""
    ].filter(Boolean).join(" · ");

    var scadenzaHtml = "";
    if (conScadenza && f.data_fine) {
      var giorni = servizi.giorniDaOggi(f.data_fine);
      var classe = giorni < 0 ? "overdue" : (giorni <= 14 ? "soon" : "ok");
      var testo = giorni < 0
        ? "Scaduta da " + Math.abs(giorni) + (Math.abs(giorni) === 1 ? " giorno" : " giorni")
        : giorni === 0 ? "Scade oggi"
        : "Tra " + giorni + (giorni === 1 ? " giorno" : " giorni");
      scadenzaHtml = '<span class="due ' + classe + '">' + esc(testo) + "</span>";
    }

    var cambioStato = "";
    if (permessi.puo(stato.profilo.livello, "modifica")) {
      cambioStato = '<label class="cambio-stato">Stato ' +
        '<select data-cambia-stato="' + esc(f.id) + '" aria-label="Cambia stato formazione">' +
        Object.keys(regole.statiFormazione).map(function (codice) {
          return '<option value="' + codice + '"' +
            (codice === f.stato ? " selected" : "") + ">" +
            esc(regole.statiFormazione[codice].etichetta) + "</option>";
        }).join("") + "</select></label>";
    }

    return '<div class="row-item' + (errori.length ? " has-errors" : "") + '">' +
      '<div class="row-main"><strong>' + esc(servizi.nomeSoggetto(soggetto) || "Soggetto") +
      '</strong><div class="meta">' + esc(meta) + "</div></div>" +
      '<span class="period' + (f.data_inizio && f.data_fine ? "" : " missing") + '">' +
      esc(periodo) + "</span>" + scadenzaHtml + pillStato(f.stato) + cambioStato +
      (permessi.puo(stato.profilo.livello, "elimina")
        ? bottoneElimina("formazione", f.id,
            "formazione di " + (servizi.nomeSoggetto(soggetto) || "soggetto")) : "") +
      (errori.length ? '<div class="row-err">' + esc(errori.join(" · ")) + "</div>" : "") +
      "</div>";
  }

  function renderFormazioni(stato, filtrate) {
    var puoAggiungere = permessi.puo(stato.profilo.livello, "aggiungi");
    el("formazioni-azioni").innerHTML = puoAggiungere ? bottoneNuovo("formazione", "Nuova formazione") : "";
    el("formazioni-count").textContent = filtrate.length === 1
      ? "1 formazione trovata" : filtrate.length + " formazioni trovate";
    el("formazioni-list").innerHTML = filtrate.length
      ? filtrate.map(function (f) { return rigaFormazione(stato, f, false); }).join("")
      : vuoto(stato.dati.formazioni.length ? "Nessuna formazione con questi filtri" : "Nessuna formazione presente",
          stato.dati.formazioni.length ? "Prova a cambiare ricerca o stato."
            : (puoAggiungere ? "Registra la prima formazione collegando soggetto, corso e periodo."
                             : "Non ci sono formazioni visibili con il tuo livello di accesso."),
          (!stato.dati.formazioni.length && puoAggiungere)
            ? bottoneNuovo("formazione", "Nuova formazione") : "");
  }

  function renderScadenze(stato) {
    var elenco = servizi.scadenze(stato.dati);
    el("scadenze-list").innerHTML = elenco.length
      ? elenco.map(function (f) { return rigaFormazione(stato, f, true); }).join("")
      : vuoto("Nessuna scadenza in vista",
          "Le formazioni non concluse con una data fine compariranno qui, in ordine di scadenza.");
  }

  /* ---------- Catalogo: qualifiche e corsi ---------- */
  function renderCatalogo(stato) {
    var dati = stato.dati;
    var puoAggiungere = permessi.puo(stato.profilo.livello, "aggiungi");
    var puoEliminare = permessi.puo(stato.profilo.livello, "elimina");
    el("qualifiche-azioni").innerHTML = puoAggiungere ? bottoneNuovo("qualifica", "Nuova qualifica") : "";
    el("corsi-azioni").innerHTML = puoAggiungere ? bottoneNuovo("corso", "Nuovo corso") : "";

    el("qualifiche-list").innerHTML = dati.qualifiche.length
      ? dati.qualifiche.map(function (q) {
          var usata = dati.soggetti.filter(function (s) { return s.qualifica_id === q.id; }).length;
          return '<div class="row-item"><div class="row-main"><strong>' + esc(q.nome) +
            "</strong>" + (q.descrizione ? '<div class="meta">' + esc(q.descrizione) + "</div>" : "") +
            '</div><span class="meta">' + usata + (usata === 1 ? " soggetto" : " soggetti") + "</span>" +
            (puoEliminare ? bottoneElimina("qualifica", q.id, q.nome) : "") + "</div>";
        }).join("")
      : vuoto("Nessuna qualifica presente",
          puoAggiungere ? "Inserisci le qualifiche usate nelle aziende clienti."
                        : "Il catalogo qualifiche è ancora vuoto.",
          puoAggiungere ? bottoneNuovo("qualifica", "Nuova qualifica") : "");

    el("corsi-list").innerHTML = dati.corsi.length
      ? dati.corsi.map(function (c) {
          var usato = dati.formazioni.filter(function (f) { return f.corso_id === c.id; }).length;
          var meta = [c.descrizione,
            c.ore_previste != null ? c.ore_previste + " ore previste" : ""].filter(Boolean).join(" · ");
          return '<div class="row-item"><div class="row-main"><strong>' + esc(c.nome) +
            "</strong>" + (meta ? '<div class="meta">' + esc(meta) + "</div>" : "") +
            '</div><span class="meta">' + usato + (usato === 1 ? " formazione" : " formazioni") + "</span>" +
            (puoEliminare ? bottoneElimina("corso", c.id, c.nome) : "") + "</div>";
        }).join("")
      : vuoto("Nessun corso presente",
          puoAggiungere ? "Inserisci i percorsi formativi proposti alle aziende."
                        : "Il catalogo corsi è ancora vuoto.",
          puoAggiungere ? bottoneNuovo("corso", "Nuovo corso") : "");
  }

  /* ---------- Report ---------- */
  function renderReport(stato) {
    var dati = stato.dati;
    var corpoAziende = el("report-aziende").querySelector("tbody");
    if (!dati.aziende.length) {
      corpoAziende.innerHTML = '<tr><td data-label="Azienda" colspan="4">Nessuna azienda presente.</td></tr>';
    } else {
      corpoAziende.innerHTML = dati.aziende.map(function (a) {
        var soggetti = dati.soggetti.filter(function (s) { return s.azienda_id === a.id; }).length;
        var inCorso = dati.formazioni.filter(function (f) {
          return f.azienda_id === a.id && f.stato === "in_corso";
        }).length;
        var errori = dati.formazioni.filter(function (f) {
          return f.azienda_id === a.id && regole.erroriFormazioneSalvata(f).length > 0;
        }).length;
        return '<tr><td data-label="Azienda">' + esc(a.ragione_sociale) + "</td>" +
          '<td data-label="Soggetti" class="num">' + soggetti + "</td>" +
          '<td data-label="In corso" class="num">' + inCorso + "</td>" +
          '<td data-label="Errori" class="num">' + errori + "</td></tr>";
      }).join("") +
      '<tr class="totale"><td data-label="Totale">Totale</td>' +
      '<td data-label="Soggetti" class="num">' + dati.soggetti.length + "</td>" +
      '<td data-label="In corso" class="num">' +
        dati.formazioni.filter(function (f) { return f.stato === "in_corso"; }).length + "</td>" +
      '<td data-label="Errori" class="num">' +
        dati.formazioni.filter(function (f) {
          return regole.erroriFormazioneSalvata(f).length > 0;
        }).length + "</td></tr>";
    }

    el("report-stati").querySelector("tbody").innerHTML =
      Object.keys(regole.statiFormazione).map(function (codice) {
        var n = dati.formazioni.filter(function (f) { return f.stato === codice; }).length;
        return '<tr><td data-label="Stato">' + pillStato(codice) + "</td>" +
          '<td data-label="Formazioni" class="num">' + n + "</td></tr>";
      }).join("");

    var puoEsportare = permessi.puo(stato.profilo.livello, "esporta");
    el("btn-csv").hidden = !puoEsportare;
    el("export-nota").textContent = puoEsportare
      ? "Il file contiene soggetti e formazioni visibili, con celle protette. Lo scarico viene registrato."
      : "Lo scarico CSV è riservato all'amministratore.";
  }

  /* ---------- Utenti e permessi ---------- */
  function renderUtenti(stato) {
    var dati = stato.dati;
    var aziende = servizi.indicizza(dati.aziende);
    var amministratore = permessi.puo(stato.profilo.livello, "gestisciUtenti");
    el("utenti-nota").textContent = amministratore
      ? "Elenco degli account con accesso al gestionale. Creazione di nuovi utenti e cambio di livello restano operazioni dell'amministratore dal pannello di gestione account."
      : "Vedi soltanto il tuo profilo. L'elenco completo degli utenti è riservato all'amministratore.";
    el("utenti-list").innerHTML = dati.profili.map(function (p) {
      return '<article class="utente-card"><div class="utente-head"><h3>' + esc(p.nome) +
        '</h3><span class="pill ' + (p.attivo ? "completata" : "sospesa") + '">' +
        (p.attivo ? "Attivo" : "Disattivato") + "</span></div>" +
        '<p class="meta">' + esc(p.email) + "</p>" +
        '<dl class="fields"><dt>Livello</dt><dd>' +
        esc(permessi.etichettaLivello(p.livello)) + "</dd>" +
        "<dt>Azienda</dt><dd>" +
        esc(p.azienda_id && aziende[p.azienda_id]
          ? aziende[p.azienda_id].ragione_sociale : "—") + "</dd></dl></article>";
    }).join("") || vuoto("Nessun profilo visibile", "Il tuo profilo non risulta caricato.");

    var livelli = Object.keys(permessi.livelli);
    var tabella = el("matrice-permessi");
    tabella.querySelector("thead").innerHTML = "<tr><th>Azione</th>" + livelli.map(function (l) {
      return '<th class="' + (l === stato.profilo.livello ? "perm-cella attiva" : "") + '">' +
        esc(permessi.etichettaLivello(l)) + "</th>";
    }).join("") + "</tr>";
    tabella.querySelector("tbody").innerHTML = permessi.azioni.map(function (a) {
      return '<tr><td data-label="Azione">' + esc(a.etichetta) + "</td>" +
        livelli.map(function (l) {
          var ok = permessi.puo(l, a.codice);
          return '<td data-label="' + esc(permessi.etichettaLivello(l)) +
            '" class="perm-cella ' + (ok ? "ok" : "no") +
            (l === stato.profilo.livello ? " attiva" : "") + '">' +
            (ok ? "✓ Sì" : "— No") + "</td>";
        }).join("") + "</tr>";
    }).join("");
  }

  /* ---------- Sicurezza e registro ---------- */
  function renderSicurezza(stato, controlli) {
    var superati = controlli.filter(function (c) { return c.superato; }).length;
    el("sicurezza-riepilogo").textContent =
      "Controlli eseguiti dal vivo sulla pagina collegata: " + superati + " su " +
      controlli.length + " superati. Le regole di accesso per livello e per azienda " +
      "sono applicate dal database a ogni richiesta.";
    el("controlli-list").innerHTML = controlli.map(function (c) {
      return '<div class="check-item"><span class="check-badge ' +
        (c.superato ? "ok" : "no") + '">' + (c.superato ? "Superato" : "Da verificare") +
        "</span><div><strong>" + esc(c.nome) + "</strong><p>" + esc(c.dettaglio) +
        "</p></div></div>";
    }).join("");

    var puoRegistro = permessi.puo(stato.profilo.livello, "registro");
    el("registro-card").hidden = !puoRegistro;
    if (!puoRegistro) return;
    var profili = servizi.indicizza(stato.dati.profili);
    el("registro-list").innerHTML = stato.dati.registro.length
      ? stato.dati.registro.map(function (r) {
          var chi = profili[r.utente_id] ? profili[r.utente_id].nome : "Utente";
          return '<div class="log-item"><span class="log-ora">' +
            esc(servizi.formattaDataOra(r.creato_il)) + "</span><div><strong>" +
            esc(r.azione) + "</strong> · " + esc(r.entita) +
            "<p>" + esc(chi) + "</p></div></div>";
        }).join("")
      : vuoto("Registro ancora vuoto",
          "Accessi, inserimenti, modifiche, eliminazioni ed export compariranno qui.");
  }

  /* ---------- Campi finestra modulo generica ---------- */
  /* campi: [{ nome, etichetta, tipo, obbligatorio, opzioni, segnaposto, intera, massimo }] */
  function disegnaCampi(campi, valori, errori) {
    return campi.map(function (c) {
      var valore = valori[c.nome] == null ? "" : valori[c.nome];
      var errore = errori[c.nome];
      var controllo;
      if (c.tipo === "select") {
        controllo = '<select id="campo-' + c.nome + '" name="' + c.nome + '"' +
          (errore ? ' aria-invalid="true" class="campo-errore"' : "") + ">" +
          (c.opzioni || []).map(function (o) {
            return '<option value="' + esc(o.valore) + '"' +
              (String(o.valore) === String(valore) ? " selected" : "") + ">" +
              esc(o.etichetta) + "</option>";
          }).join("") + "</select>";
      } else {
        var tastiera = { email: "email", tel: "tel", number: "decimal" }[c.tipo] || "";
        controllo = '<input type="' + (c.tipo || "text") + '" id="campo-' + c.nome +
          '" name="' + c.nome + '" value="' + esc(valore) + '"' +
          (c.segnaposto ? ' placeholder="' + esc(c.segnaposto) + '"' : "") +
          (c.massimo ? ' maxlength="' + c.massimo + '"' : "") +
          (c.tipo === "number" ? ' min="0" step="0.5"' : "") +
          (tastiera ? ' inputmode="' + tastiera + '"' : "") +
          ' autocomplete="off"' +
          (errore ? ' aria-invalid="true" class="campo-errore"' : "") + ">";
      }
      return '<div class="field' + (c.intera ? " full" : "") + '">' +
        '<label for="campo-' + c.nome + '">' + esc(c.etichetta) +
        (c.obbligatorio ? ' <span class="obbligatorio" aria-hidden="true">*</span>' : "") +
        "</label>" + controllo +
        (errore ? '<p class="errore-campo" role="alert">' + esc(errore) + "</p>" : "") +
        "</div>";
    }).join("");
  }

  GF.interfaccia = {
    el: el,
    vuoto: vuoto,
    renderUtente: renderUtente,
    renderDashboard: renderDashboard,
    renderAziende: renderAziende,
    renderFiltroAziende: renderFiltroAziende,
    renderSoggetti: renderSoggetti,
    renderFormazioni: renderFormazioni,
    renderScadenze: renderScadenze,
    renderCatalogo: renderCatalogo,
    renderReport: renderReport,
    renderUtenti: renderUtenti,
    renderSicurezza: renderSicurezza,
    disegnaCampi: disegnaCampi
  };
})(window);
