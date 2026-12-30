/* Modulo: avvio e gestione delle azioni.
   Collega autenticazione, archivio dati, regole, permessi, servizi e
   interfaccia. L'interfaccia del gestionale resta bloccata finché
   l'accesso personale e il profilo attivo non sono verificati.
   Ogni azione sensibile verifica il livello prima di proseguire;
   le stesse regole sono applicate dal database. */
(function () {
  "use strict";
  var GF = window.GF;
  var regole = GF.regole, permessi = GF.permessi, servizi = GF.servizi;
  var auth = GF.autenticazione, archivio = GF.archivio, ui = GF.interfaccia;
  var recupero = GF.recuperoPassword;
  var el = ui.el;

  var stato = { profilo: null, dati: null };
  var moduloCorrente = null;   /* { tipo, definizione, valori } */
  var confermaCorrente = null; /* { azione, richiedeTesto } */
  var toastTimer = null;
  var recuperoInCorso = false;
  var attesaRecuperoTimer = null;

  /* ---------- Messaggi ---------- */
  function toast(messaggio, errore) {
    var t = el("toast");
    t.textContent = messaggio;
    t.className = "toast show" + (errore ? " err-toast" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = "toast"; }, 4200);
  }

  function erroreLogin(messaggio) {
    var box = el("login-errore");
    box.textContent = messaggio || "";
    box.hidden = !messaggio;
  }

  function infoLogin(messaggio) {
    var box = el("login-info");
    box.textContent = messaggio || "";
    box.hidden = !messaggio;
  }

  /* ---------- Viste login / gestionale ---------- */
  var SCHERMATE_ACCESSO = {
    "accesso": {
      form: "login-form", titolo: "Accedi",
      intro: "[DA PERSONALIZZARE: nome azienda] — accesso riservato agli utenti autorizzati, con account personale e livello assegnato.",
      fuoco: "login-email"
    },
    "recupero": {
      form: "recupero-form", titolo: "Recupera la password",
      intro: "Inserisci l'email del tuo account: ti invieremo un link per scegliere una nuova password.",
      fuoco: "recupero-email"
    },
    "nuova-password": {
      form: "nuova-password-form", titolo: "Scegli una nuova password",
      intro: "Imposta una password diversa da quella precedente. Al termine dovrai accedere con la nuova password.",
      fuoco: "nuova-password"
    }
  };

  function mostraSchermataAccesso(nome, conFuoco) {
    var schermata = SCHERMATE_ACCESSO[nome] || SCHERMATE_ACCESSO.accesso;
    Object.keys(SCHERMATE_ACCESSO).forEach(function (chiave) {
      el(SCHERMATE_ACCESSO[chiave].form).hidden = chiave !== nome;
    });
    el("login-titolo").textContent = schermata.titolo;
    el("login-intro").textContent = schermata.intro;
    if (conFuoco) el(schermata.fuoco).focus();
  }

  function mostraLogin(schermata) {
    el("vista-app").hidden = true;
    el("vista-login").hidden = false;
    document.body.dataset.vista = "login";
    mostraSchermataAccesso(schermata || "accesso", false);
    chiudiPannelli();
  }

  function mostraApp() {
    el("vista-login").hidden = true;
    el("vista-app").hidden = false;
    document.body.dataset.vista = "app";
  }

  /* ---------- Pannelli Altro e Profilo ---------- */
  function apriPannello(id, bottoneId) {
    chiudiPannelli();
    el(id).hidden = false;
    el(bottoneId).setAttribute("aria-expanded", "true");
    var chiudi = el(id).querySelector("[data-chiudi-pannello]");
    if (chiudi) chiudi.focus();
  }

  function chiudiPannelli() {
    ["pannello-altro", "pannello-profilo"].forEach(function (id) {
      var pannello = el(id);
      if (pannello) pannello.hidden = true;
    });
    ["btn-altro", "btn-profilo"].forEach(function (id) {
      var bottone = el(id);
      if (bottone) bottone.setAttribute("aria-expanded", "false");
    });
  }

  function sessioneScaduta() {
    stato.profilo = null;
    stato.dati = null;
    auth.esci();
    mostraLogin();
    erroreLogin("Sessione scaduta. Accedi di nuovo per continuare.");
  }

  function gestisciErrore(e) {
    var messaggio = e && e.message ? e.message : "Operazione non riuscita. Riprova.";
    if (messaggio.indexOf("Sessione scaduta") === 0) { sessioneScaduta(); return; }
    toast(messaggio, true);
  }

  /* ---------- Caricamento e disegno ---------- */
  function nomeAziendaProfilo() {
    if (!stato.profilo || !stato.profilo.azienda_id || !stato.dati) return "";
    var aziende = servizi.indicizza(stato.dati.aziende);
    var a = aziende[stato.profilo.azienda_id];
    return a ? a.ragione_sociale : "";
  }

  function disegnaTutto() {
    ui.renderUtente(stato.profilo, nomeAziendaProfilo());
    ui.renderDashboard(stato);
    ui.renderAziende(stato);
    ui.renderFiltroAziende(stato);
    disegnaSoggetti();
    disegnaFormazioni();
    ui.renderScadenze(stato);
    ui.renderCatalogo(stato);
    ui.renderReport(stato);
    ui.renderUtenti(stato);
    ui.renderSicurezza(stato, servizi.controlliSicurezza({
      profilo: stato.profilo,
      registroOk: archivio.registroFunzionante()
    }));
  }

  function disegnaSoggetti() {
    var filtrati = servizi.filtraSoggetti(stato.dati, {
      ricerca: el("f-search").value,
      aziendaId: el("f-azienda").value,
      soloErrori: el("f-errori").checked
    });
    ui.renderSoggetti(stato, filtrati);
  }

  function disegnaFormazioni() {
    var filtrate = servizi.filtraFormazioni(stato.dati, {
      ricerca: el("ff-search").value,
      stato: el("ff-stato").value
    });
    ui.renderFormazioni(stato, filtrate);
  }

  function ricarica() {
    return archivio.caricaTutto(permessi.puo(stato.profilo.livello, "registro"))
      .then(function (dati) {
        stato.dati = dati;
        disegnaTutto();
      });
  }

  /* Dopo l'autenticazione: profilo obbligatorio, attivo e con livello valido. */
  function entra(sessione, nuovoAccesso) {
    return archivio.profilo(sessione.utenteId).then(function (profilo) {
      if (!profilo || !profilo.attivo || !permessi.livelloValido(profilo.livello) ||
          (profilo.livello === "azienda" && !profilo.azienda_id)) {
        return auth.esci().then(function () {
          mostraLogin();
          erroreLogin("Il tuo account non ha un profilo attivo nel gestionale. " +
            "Contatta l'amministratore per l'abilitazione.");
          throw new Error("__accesso_negato__");
        });
      }
      stato.profilo = profilo;
      return ricarica().then(function () {
        mostraApp();
        if (nuovoAccesso) {
          archivio.registra("accesso", "profili", profilo.id,
            { livello: profilo.livello }).then(function () {
              if (permessi.puo(profilo.livello, "registro")) ricarica().catch(function () {});
            });
        }
      });
    });
  }

  /* ---------- Accesso e uscita ---------- */
  function inviaLogin(evento) {
    evento.preventDefault();
    erroreLogin("");
    infoLogin("");
    var email = regole.pulisciTesto(el("login-email").value).toLowerCase();
    var password = el("login-password").value;
    var campoEmail = el("login-email"), campoPassword = el("login-password");
    campoEmail.classList.toggle("campo-errore", !regole.emailValida(email));
    campoPassword.classList.toggle("campo-errore", !password);
    if (!regole.emailValida(email)) {
      erroreLogin("Inserisci un indirizzo email valido.");
      campoEmail.focus();
      return;
    }
    if (!password) {
      erroreLogin("Inserisci la password.");
      campoPassword.focus();
      return;
    }
    var bottone = el("btn-login");
    bottone.disabled = true;
    bottone.textContent = "Accesso in corso…";
    auth.accedi(email, password).then(function (sessione) {
      campoPassword.value = "";
      return entra(sessione, true);
    }).then(function () {
      toast("Benvenuto, " + (stato.profilo.nome || stato.profilo.email) + ".");
    }).catch(function (e) {
      if (e && e.message === "__accesso_negato__") return;
      campoPassword.value = "";
      erroreLogin(e && e.message ? e.message : "Accesso non riuscito. Riprova.");
    }).then(function () {
      bottone.disabled = false;
      bottone.textContent = "Accedi";
    });
  }

  /* ---------- Recupero password ---------- */
  function erroreCampo(idCampo, idErrore, messaggio) {
    el(idCampo).classList.toggle("campo-errore", !!messaggio);
    el(idCampo).setAttribute("aria-invalid", messaggio ? "true" : "false");
    var box = el(idErrore);
    box.textContent = messaggio || "";
    box.hidden = !messaggio;
  }

  function apriRecupero() {
    erroreLogin("");
    infoLogin("");
    var emailAccesso = regole.pulisciTesto(el("login-email").value).toLowerCase();
    if (emailAccesso) el("recupero-email").value = emailAccesso;
    mostraSchermataAccesso("recupero", true);
  }

  function tornaAccesso() {
    erroreLogin("");
    infoLogin("");
    var emailRecupero = regole.pulisciTesto(el("recupero-email").value).toLowerCase();
    if (emailRecupero) el("login-email").value = emailRecupero;
    mostraSchermataAccesso("accesso", true);
  }

  /* Pausa tra un invio e l'altro, con conto alla rovescia sul pulsante. */
  function pausaInvioRecupero(secondi) {
    var bottone = el("btn-recupero");
    clearInterval(attesaRecuperoTimer);
    var restanti = secondi;
    bottone.disabled = true;
    bottone.textContent = "Potrai inviare di nuovo tra " + restanti + " secondi";
    attesaRecuperoTimer = setInterval(function () {
      restanti -= 1;
      if (restanti <= 0) {
        clearInterval(attesaRecuperoTimer);
        bottone.disabled = false;
        bottone.textContent = "Invia di nuovo il link";
      } else {
        bottone.textContent = "Potrai inviare di nuovo tra " + restanti +
          (restanti === 1 ? " secondo" : " secondi");
      }
    }, 1000);
  }

  function inviaRecupero(evento) {
    evento.preventDefault();
    erroreLogin("");
    infoLogin("");
    var email = regole.pulisciTesto(el("recupero-email").value).toLowerCase();
    el("recupero-email").value = email;
    if (!regole.emailValida(email)) {
      erroreCampo("recupero-email", "recupero-email-errore",
        "Inserisci un indirizzo email valido.");
      el("recupero-email").focus();
      return;
    }
    erroreCampo("recupero-email", "recupero-email-errore", "");
    var bottone = el("btn-recupero");
    bottone.disabled = true;
    bottone.textContent = "Invio in corso…";
    auth.richiediRecupero(email, recupero.indirizzoRitorno()).then(function () {
      /* Messaggio identico in ogni caso: non rivela se l'account esiste. */
      infoLogin("Se l'email è registrata, riceverai un link per reimpostare " +
        "la password. Controlla anche la cartella spam.");
      pausaInvioRecupero(30);
    }).catch(function (e) {
      erroreLogin(e && e.message ? e.message : "Invio non riuscito. Riprova.");
      bottone.disabled = false;
      bottone.textContent = "Invia link di recupero";
    });
  }

  function aggiornaRequisiti() {
    var requisiti = regole.requisitiPassword(el("nuova-password").value);
    document.querySelectorAll("#requisiti-password [data-requisito]").forEach(function (voce) {
      voce.classList.toggle("ok", !!requisiti[voce.dataset.requisito]);
    });
  }

  function inviaNuovaPassword(evento) {
    evento.preventDefault();
    erroreLogin("");
    infoLogin("");
    var nuova = el("nuova-password").value;
    var conferma = el("conferma-password").value;
    var errori = regole.validaNuovaPassword(nuova, conferma);
    erroreCampo("nuova-password", "nuova-password-errore", errori.nuova_password || "");
    erroreCampo("conferma-password", "conferma-password-errore", errori.conferma_password || "");
    if (errori.nuova_password) { el("nuova-password").focus(); return; }
    if (errori.conferma_password) { el("conferma-password").focus(); return; }
    var bottone = el("btn-nuova-password");
    bottone.disabled = true;
    bottone.textContent = "Salvataggio in corso…";
    auth.aggiornaPassword(nuova).then(function (email) {
      recuperoInCorso = false;
      el("nuova-password").value = "";
      el("conferma-password").value = "";
      aggiornaRequisiti();
      if (email) el("login-email").value = email;
      /* Chiusura controllata della sessione temporanea: si rientra
         soltanto accedendo con la nuova password. */
      return auth.esci();
    }).then(function () {
      mostraLogin("accesso");
      erroreLogin("");
      infoLogin("Password aggiornata. Accedi con la nuova password.");
      el("login-password").focus();
    }).catch(function (e) {
      el("conferma-password").value = "";
      erroreLogin(e && e.message ? e.message : "Aggiornamento non riuscito. Riprova.");
    }).then(function () {
      bottone.disabled = false;
      bottone.textContent = "Salva nuova password";
    });
  }

  /* Ritorno dal link email: ha la precedenza sul ripristino sessione.
     L'indirizzo viene ripulito subito, prima di qualunque altra azione. */
  function gestisciLinkRecupero() {
    var esito = recupero.analizzaLink(window.location.href);
    if (!esito) return false;
    recupero.pulisciUrlCorrente();
    if (esito.tipo === "errore") {
      mostraLogin("recupero");
      erroreLogin(esito.messaggio);
      el("recupero-email").focus();
      return true;
    }
    if (esito.tipo === "recupero") {
      auth.impostaSessioneRecupero(esito.accessToken, esito.refreshToken, esito.scadeTraSecondi);
      recuperoInCorso = true;
      mostraLogin("nuova-password");
      infoLogin("Link verificato. Scegli ora la nuova password.");
      el("nuova-password").focus();
      return true;
    }
    /* Codice monouso da confermare al servizio prima di proseguire. */
    mostraLogin("nuova-password");
    el("login-caricamento").textContent = "Verifica del link di recupero in corso…";
    el("login-caricamento").hidden = false;
    el("login-moduli").hidden = true;
    auth.verificaCodiceRecupero(esito.codiceMonouso).then(function () {
      recuperoInCorso = true;
      infoLogin("Link verificato. Scegli ora la nuova password.");
      el("nuova-password").focus();
    }).catch(function (e) {
      mostraSchermataAccesso("recupero", false);
      erroreLogin(e && e.message ? e.message : recupero.messaggioLinkNonValido(""));
      el("recupero-email").focus();
    }).then(function () {
      el("login-caricamento").hidden = true;
      el("login-caricamento").textContent = "Verifica della sessione in corso…";
      el("login-moduli").hidden = false;
    });
    return true;
  }

  function esci() {
    var profilo = stato.profilo;
    var registrazione = profilo
      ? archivio.registra("uscita", "profili", profilo.id, {})
      : Promise.resolve(false);
    registrazione.then(function () { return auth.esci(); }).then(function () {
      stato.profilo = null;
      stato.dati = null;
      mostraLogin();
      erroreLogin("");
      infoLogin("Sei uscito dal gestionale. A presto.");
    });
  }

  /* ---------- Definizioni moduli di inserimento ---------- */
  function opzioni(elenco, etichetta, segnaposto) {
    return [{ valore: "", etichetta: segnaposto }].concat(elenco.map(function (r) {
      return { valore: r.id, etichetta: etichetta(r) };
    }));
  }

  var DEFINIZIONI = {
    azienda: {
      titolo: "Nuova azienda",
      intro: "Azienda cliente in cui si svolge la formazione dei soggetti.",
      tabella: "aziende",
      valida: regole.validaAzienda,
      campi: function () {
        return [
          { nome: "ragione_sociale", etichetta: "Ragione sociale", obbligatorio: true, intera: true, massimo: 160, segnaposto: "Esempio: Rossi Costruzioni SRL" },
          { nome: "piva", etichetta: "Partita IVA", massimo: 11, segnaposto: "11 cifre" },
          { nome: "referente", etichetta: "Referente", massimo: 90 },
          { nome: "email", etichetta: "Email", tipo: "email", massimo: 120 },
          { nome: "telefono", etichetta: "Telefono", tipo: "tel", massimo: 30 }
        ];
      },
      prepara: function (v) {
        return {
          ragione_sociale: regole.pulisciTesto(v.ragione_sociale, 160),
          piva: regole.pulisciTesto(v.piva).replace(/\s/g, "") || null,
          referente: regole.pulisciTesto(v.referente, 90) || null,
          email: regole.pulisciTesto(v.email).toLowerCase() || null,
          telefono: regole.pulisciTesto(v.telefono, 30) || null
        };
      },
      successo: "Azienda inserita."
    },
    qualifica: {
      titolo: "Nuova qualifica",
      intro: "Qualifica dei soggetti in formazione, scelta poi da elenco controllato.",
      tabella: "qualifiche",
      valida: regole.validaQualifica,
      campi: function () {
        return [
          { nome: "nome", etichetta: "Nome qualifica", obbligatorio: true, intera: true, massimo: 90, segnaposto: "Esempio: Magazziniere" },
          { nome: "descrizione", etichetta: "Descrizione", intera: true, massimo: 200 }
        ];
      },
      prepara: function (v) {
        return {
          nome: regole.pulisciTesto(v.nome, 90),
          descrizione: regole.pulisciTesto(v.descrizione, 200) || null
        };
      },
      successo: "Qualifica inserita."
    },
    corso: {
      titolo: "Nuovo corso",
      intro: "Percorso formativo proposto alle aziende clienti.",
      tabella: "corsi",
      valida: regole.validaCorso,
      campi: function () {
        return [
          { nome: "nome", etichetta: "Nome corso", obbligatorio: true, intera: true, massimo: 140, segnaposto: "Esempio: Sicurezza sul lavoro — base" },
          { nome: "ore_previste", etichetta: "Ore previste", tipo: "number" },
          { nome: "descrizione", etichetta: "Descrizione", massimo: 200 }
        ];
      },
      prepara: function (v) {
        return {
          nome: regole.pulisciTesto(v.nome, 140),
          descrizione: regole.pulisciTesto(v.descrizione, 200) || null,
          ore_previste: regole.numero(v.ore_previste)
        };
      },
      successo: "Corso inserito."
    },
    soggetto: {
      titolo: "Nuovo soggetto",
      intro: "Persona interna a un'azienda da inserire in formazione, con azienda e qualifica.",
      tabella: "soggetti",
      valida: regole.validaSoggetto,
      prerequisito: function () {
        if (!stato.dati.aziende.length) return "Inserisci prima almeno un'azienda.";
        if (!stato.dati.qualifiche.length) return "Inserisci prima almeno una qualifica dal Catalogo.";
        return "";
      },
      campi: function () {
        return [
          { nome: "nome", etichetta: "Nome", obbligatorio: true, massimo: 70 },
          { nome: "cognome", etichetta: "Cognome", obbligatorio: true, massimo: 70 },
          { nome: "azienda_id", etichetta: "Azienda", tipo: "select", obbligatorio: true,
            opzioni: opzioni(stato.dati.aziende, function (a) { return a.ragione_sociale; }, "Scegli l'azienda") },
          { nome: "qualifica_id", etichetta: "Qualifica", tipo: "select", obbligatorio: true,
            opzioni: opzioni(stato.dati.qualifiche, function (q) { return q.nome; }, "Scegli la qualifica") },
          { nome: "codice_fiscale", etichetta: "Codice fiscale", massimo: 16 },
          { nome: "email", etichetta: "Email", tipo: "email", massimo: 120 },
          { nome: "telefono", etichetta: "Telefono", tipo: "tel", massimo: 30 }
        ];
      },
      prepara: function (v) {
        return {
          nome: regole.pulisciTesto(v.nome, 70),
          cognome: regole.pulisciTesto(v.cognome, 70),
          azienda_id: v.azienda_id,
          qualifica_id: v.qualifica_id,
          codice_fiscale: regole.pulisciTesto(v.codice_fiscale).toUpperCase() || null,
          email: regole.pulisciTesto(v.email).toLowerCase() || null,
          telefono: regole.pulisciTesto(v.telefono, 30) || null,
          creato_da: stato.profilo.id,
          aggiornato_da: stato.profilo.id
        };
      },
      successo: "Soggetto inserito."
    },
    formazione: {
      titolo: "Nuova formazione",
      intro: "Collega soggetto, corso e periodo. Azienda e qualifica sono prese dalla scheda del soggetto.",
      tabella: "formazioni",
      valida: regole.validaFormazione,
      prerequisito: function () {
        if (!stato.dati.soggetti.length) return "Inserisci prima almeno un soggetto.";
        if (!stato.dati.corsi.length) return "Inserisci prima almeno un corso dal Catalogo.";
        return "";
      },
      campi: function () {
        var aziende = servizi.indicizza(stato.dati.aziende);
        return [
          { nome: "soggetto_id", etichetta: "Soggetto", tipo: "select", obbligatorio: true, intera: true,
            opzioni: opzioni(stato.dati.soggetti, function (s) {
              var a = aziende[s.azienda_id];
              return servizi.nomeSoggetto(s) + (a ? " — " + a.ragione_sociale : "");
            }, "Scegli il soggetto") },
          { nome: "corso_id", etichetta: "Corso / percorso", tipo: "select", obbligatorio: true, intera: true,
            opzioni: opzioni(stato.dati.corsi, function (c) { return c.nome; }, "Scegli il corso") },
          { nome: "data_inizio", etichetta: "Data inizio", tipo: "date", obbligatorio: true },
          { nome: "data_fine", etichetta: "Data fine", tipo: "date", obbligatorio: true },
          { nome: "stato", etichetta: "Stato formazione", tipo: "select", obbligatorio: true,
            opzioni: Object.keys(regole.statiFormazione).map(function (codice) {
              return { valore: codice, etichetta: regole.statiFormazione[codice].etichetta };
            }) },
          { nome: "ore_previste", etichetta: "Ore previste", tipo: "number" },
          { nome: "formatore", etichetta: "Formatore", massimo: 90, intera: true }
        ];
      },
      prepara: function (v) {
        var soggetti = servizi.indicizza(stato.dati.soggetti);
        var corsi = servizi.indicizza(stato.dati.corsi);
        var soggetto = soggetti[v.soggetto_id] || {};
        var corso = corsi[v.corso_id] || {};
        var ore = regole.numero(v.ore_previste);
        return {
          soggetto_id: v.soggetto_id,
          corso_id: v.corso_id,
          azienda_id: soggetto.azienda_id || null,
          qualifica_id: soggetto.qualifica_id || null,
          data_inizio: v.data_inizio,
          data_fine: v.data_fine,
          stato: v.stato || "da_iniziare",
          ore_previste: ore != null ? ore : (corso.ore_previste != null ? corso.ore_previste : null),
          formatore: regole.pulisciTesto(v.formatore, 90) || null,
          creato_da: stato.profilo.id,
          aggiornato_da: stato.profilo.id
        };
      },
      successo: "Formazione inserita."
    }
  };

  /* ---------- Finestra modulo ---------- */
  function apriModulo(tipo, valoriIniziali) {
    if (!permessi.puo(stato.profilo.livello, "aggiungi")) {
      toast("Il tuo livello non consente inserimenti.", true);
      return;
    }
    var definizione = DEFINIZIONI[tipo];
    if (!definizione) return;
    if (definizione.prerequisito) {
      var mancante = definizione.prerequisito();
      if (mancante) { toast(mancante, true); return; }
    }
    moduloCorrente = {
      tipo: tipo,
      definizione: definizione,
      valori: valoriIniziali || (tipo === "formazione" ? { stato: "in_corso" } : {})
    };
    el("form-title").textContent = definizione.titolo;
    el("form-intro").textContent = definizione.intro;
    el("form-errore-generale").hidden = true;
    el("form-campi").innerHTML =
      ui.disegnaCampi(definizione.campi(), moduloCorrente.valori, {});
    el("overlay-form").classList.add("open");
    var primo = el("form-campi").querySelector("input, select");
    if (primo) primo.focus();
  }

  function chiudiModulo() {
    el("overlay-form").classList.remove("open");
    moduloCorrente = null;
  }

  function valoriModulo() {
    var valori = {};
    el("form-campi").querySelectorAll("input, select").forEach(function (campo) {
      valori[campo.name] = campo.value;
    });
    return valori;
  }

  function inviaModulo(evento) {
    evento.preventDefault();
    if (!moduloCorrente) return;
    var definizione = moduloCorrente.definizione;
    var valori = valoriModulo();
    var errori = definizione.valida(valori);
    if (Object.keys(errori).length) {
      el("form-campi").innerHTML = ui.disegnaCampi(definizione.campi(), valori, errori);
      var primoErrore = el("form-campi").querySelector(".campo-errore");
      if (primoErrore) primoErrore.focus();
      toast("Controlla i campi segnalati in rosso.", true);
      return;
    }
    var bottone = el("btn-salva");
    bottone.disabled = true;
    bottone.textContent = "Salvataggio…";
    archivio.inserisci(definizione.tabella, definizione.prepara(valori))
      .then(function (riga) {
        return archivio.registra("inserimento_" + moduloCorrente.tipo,
          definizione.tabella, riga ? riga.id : null, {});
      })
      .then(function () { return ricarica(); })
      .then(function () {
        chiudiModulo();
        toast(definizione.successo);
      })
      .catch(function (e) {
        var box = el("form-errore-generale");
        box.textContent = e && e.message ? e.message : "Salvataggio non riuscito. Riprova.";
        box.hidden = false;
        if (e && e.message && e.message.indexOf("Sessione scaduta") === 0) {
          chiudiModulo();
          sessioneScaduta();
        }
      })
      .then(function () {
        bottone.disabled = false;
        bottone.textContent = "Salva";
      });
  }

  /* ---------- Finestra conferma (export ed eliminazioni) ---------- */
  function apriConferma(opzioniConferma) {
    confermaCorrente = opzioniConferma;
    el("conferma-titolo").textContent = opzioniConferma.titolo;
    el("conferma-testo").textContent = opzioniConferma.testo;
    el("btn-conferma").textContent = opzioniConferma.bottone;
    el("btn-conferma").className = opzioniConferma.pericolosa ? "btn-pericolo" : "btn-save";
    var bloccoTesto = el("conferma-testo-blocco");
    bloccoTesto.hidden = !opzioniConferma.richiedeTesto;
    el("conferma-input").value = "";
    el("btn-conferma").disabled = !!opzioniConferma.richiedeTesto;
    el("overlay-conferma").classList.add("open");
    if (opzioniConferma.richiedeTesto) el("conferma-input").focus();
    else el("btn-conferma").focus();
  }

  function chiudiConferma() {
    el("overlay-conferma").classList.remove("open");
    confermaCorrente = null;
  }

  function chiediExport() {
    if (!permessi.puo(stato.profilo.livello, "esporta")) {
      toast("Lo scarico CSV è riservato all'amministratore.", true);
      return;
    }
    apriConferma({
      titolo: "Confermi lo scarico CSV?",
      testo: "Il file conterrà " + stato.dati.soggetti.length + " soggetti e " +
        stato.dati.formazioni.length + " formazioni visibili, con celle protette. " +
        "Lo scarico viene registrato nel registro attività.",
      bottone: "Sì, scarica il file",
      azione: function () {
        servizi.scaricaCsv(stato.dati);
        archivio.registra("export_csv", "formazioni", null,
          { soggetti: stato.dati.soggetti.length, formazioni: stato.dati.formazioni.length })
          .then(function () { return ricarica(); })
          .catch(function () {});
        toast("File CSV scaricato.");
      }
    });
  }

  var TABELLE = {
    azienda: "aziende", soggetto: "soggetti", formazione: "formazioni",
    qualifica: "qualifiche", corso: "corsi"
  };

  function chiediEliminazione(tipo, id, nome) {
    if (!permessi.puo(stato.profilo.livello, "elimina")) {
      toast("Le eliminazioni sono riservate all'amministratore.", true);
      return;
    }
    apriConferma({
      titolo: "Eliminare definitivamente?",
      testo: "Stai per eliminare: " + nome + ". L'operazione non si può annullare " +
        "e viene registrata. Per confermare scrivi ELIMINA nel campo qui sotto.",
      bottone: "Elimina definitivamente",
      pericolosa: true,
      richiedeTesto: "ELIMINA",
      azione: function () {
        archivio.elimina(TABELLE[tipo], id)
          .then(function () {
            return archivio.registra("eliminazione_" + tipo, TABELLE[tipo], id, {});
          })
          .then(function () { return ricarica(); })
          .then(function () { toast("Scheda eliminata."); })
          .catch(gestisciErrore);
      }
    });
  }

  /* ---------- Cambio stato formazione ---------- */
  function cambiaStato(id, nuovoStato) {
    if (!permessi.puo(stato.profilo.livello, "modifica")) {
      toast("Il tuo livello non consente modifiche.", true);
      disegnaFormazioni();
      return;
    }
    archivio.aggiorna("formazioni", id, {
      stato: nuovoStato,
      aggiornato_da: stato.profilo.id,
      aggiornato_il: new Date().toISOString()
    }).then(function () {
      return archivio.registra("modifica_stato_formazione", "formazioni", id,
        { stato: nuovoStato });
    }).then(function () { return ricarica(); })
      .then(function () {
        toast("Stato aggiornato: " + servizi.etichettaStato(nuovoStato) + ".");
      })
      .catch(function (e) { gestisciErrore(e); ricarica().catch(function () {}); });
  }

  /* ---------- Navigazione sezioni ---------- */
  var SEZIONI_ALTRO = ["scadenze", "catalogo", "report", "utenti", "sicurezza"];

  function vaiA(sezione) {
    document.querySelectorAll(".tab-btn[data-tab]").forEach(function (b) {
      b.setAttribute("aria-selected", b.dataset.tab === sezione ? "true" : "false");
    });
    /* Su mobile le sezioni secondarie segnano come attiva la voce Altro. */
    el("btn-altro").setAttribute("aria-selected",
      SEZIONI_ALTRO.indexOf(sezione) >= 0 ? "true" : "false");
    document.querySelectorAll("section.panel").forEach(function (p) {
      p.classList.toggle("active", p.id === "panel-" + sezione);
    });
    chiudiPannelli();
    var riduciMovimento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: riduciMovimento ? "auto" : "smooth" });
  }

  /* ---------- Collegamento eventi ---------- */
  function collegaEventi() {
    el("login-form").addEventListener("submit", inviaLogin);
    el("recupero-form").addEventListener("submit", inviaRecupero);
    el("nuova-password-form").addEventListener("submit", inviaNuovaPassword);
    el("btn-password-dimenticata").addEventListener("click", apriRecupero);
    el("btn-torna-accesso").addEventListener("click", tornaAccesso);
    el("btn-nuovo-link").addEventListener("click", function () {
      auth.abbandonaRecupero();
      recuperoInCorso = false;
      el("nuova-password").value = "";
      el("conferma-password").value = "";
      aggiornaRequisiti();
      erroreLogin("");
      infoLogin("Inserisci la tua email per ricevere un nuovo link di recupero.");
      mostraSchermataAccesso("recupero", true);
    });
    el("nuova-password").addEventListener("input", aggiornaRequisiti);
    document.querySelectorAll("[data-mostra]").forEach(function (bottone) {
      bottone.addEventListener("click", function () {
        var campo = el(bottone.dataset.mostra);
        var mostra = campo.type === "password";
        campo.type = mostra ? "text" : "password";
        bottone.textContent = mostra ? "Nascondi" : "Mostra";
        campo.focus();
      });
    });
    el("btn-mostra-password").addEventListener("click", function () {
      var campo = el("login-password");
      var mostra = campo.type === "password";
      campo.type = mostra ? "text" : "password";
      this.textContent = mostra ? "Nascondi" : "Mostra";
      this.setAttribute("aria-label", mostra ? "Nascondi password" : "Mostra password");
      campo.focus();
    });
    el("btn-profilo").addEventListener("click", function () {
      apriPannello("pannello-profilo", "btn-profilo");
    });
    el("btn-altro").addEventListener("click", function () {
      apriPannello("pannello-altro", "btn-altro");
    });
    document.querySelectorAll("[data-chiudi-pannello]").forEach(function (b) {
      b.addEventListener("click", chiudiPannelli);
    });
    ["pannello-altro", "pannello-profilo"].forEach(function (id) {
      el(id).addEventListener("click", function (evento) {
        if (evento.target === this) chiudiPannelli();
      });
    });
    el("btn-esci").addEventListener("click", esci);
    el("btn-aggiorna").addEventListener("click", function () {
      var bottone = this;
      bottone.disabled = true;
      chiudiPannelli();
      ricarica().then(function () { toast("Dati aggiornati."); })
        .catch(gestisciErrore)
        .then(function () { bottone.disabled = false; });
    });

    document.querySelectorAll(".tab-btn[data-tab]").forEach(function (b) {
      b.addEventListener("click", function () { vaiA(b.dataset.tab); });
    });
    document.querySelectorAll("[data-goto]").forEach(function (b) {
      b.addEventListener("click", function () { vaiA(b.dataset.goto); });
    });
    el("kpi-errori-btn").addEventListener("click", function () {
      el("f-errori").checked = true;
      disegnaSoggetti();
      vaiA("soggetti");
    });

    ["f-search", "f-azienda", "f-errori"].forEach(function (id) {
      el(id).addEventListener("input", disegnaSoggetti);
      el(id).addEventListener("change", disegnaSoggetti);
    });
    ["ff-search", "ff-stato"].forEach(function (id) {
      el(id).addEventListener("input", disegnaFormazioni);
      el(id).addEventListener("change", disegnaFormazioni);
    });

    document.addEventListener("click", function (evento) {
      var nuovo = evento.target.closest("[data-nuovo]");
      if (nuovo) { apriModulo(nuovo.dataset.nuovo); return; }
      var perSoggetto = evento.target.closest("[data-nuova-formazione-per]");
      if (perSoggetto) {
        apriModulo("formazione", {
          soggetto_id: perSoggetto.dataset.nuovaFormazionePer, stato: "in_corso"
        });
        return;
      }
      var vediAzienda = evento.target.closest("[data-vedi-azienda]");
      if (vediAzienda) {
        el("f-azienda").value = vediAzienda.dataset.vediAzienda;
        el("f-errori").checked = false;
        disegnaSoggetti();
        vaiA("soggetti");
        return;
      }
      var elimina = evento.target.closest("[data-elimina]");
      if (elimina) {
        chiediEliminazione(elimina.dataset.elimina, elimina.dataset.id, elimina.dataset.nome);
      }
    });

    document.addEventListener("change", function (evento) {
      var select = evento.target.closest("[data-cambia-stato]");
      if (select) cambiaStato(select.dataset.cambiaStato, select.value);
    });

    el("btn-csv").addEventListener("click", chiediExport);
    el("modulo-form").addEventListener("submit", inviaModulo);
    el("btn-annulla-modulo").addEventListener("click", chiudiModulo);
    el("overlay-form").addEventListener("click", function (evento) {
      if (evento.target === this) chiudiModulo();
    });
    el("btn-annulla-conferma").addEventListener("click", chiudiConferma);
    el("overlay-conferma").addEventListener("click", function (evento) {
      if (evento.target === this) chiudiConferma();
    });
    el("conferma-input").addEventListener("input", function () {
      if (confermaCorrente && confermaCorrente.richiedeTesto) {
        el("btn-conferma").disabled =
          this.value.trim().toUpperCase() !== confermaCorrente.richiedeTesto;
      }
    });
    el("btn-conferma").addEventListener("click", function () {
      var azione = confermaCorrente && confermaCorrente.azione;
      chiudiConferma();
      if (azione) azione();
    });
    document.addEventListener("keydown", function (evento) {
      if (evento.key === "Escape") { chiudiModulo(); chiudiConferma(); chiudiPannelli(); }
    });
  }

  /* ---------- Avvio: ripristino sessione o schermata di accesso ---------- */
  function avvia() {
    collegaEventi();
    aggiornaRequisiti();
    if (gestisciLinkRecupero()) return;
    if (!auth.haSessioneSalvata()) {
      mostraLogin();
      return;
    }
    el("login-caricamento").hidden = false;
    el("login-moduli").hidden = true;
    auth.rinnova().then(function (sessione) {
      if (!sessione) throw new Error("__nessuna_sessione__");
      return entra(sessione, false);
    }).catch(function (e) {
      if (e && e.message === "__accesso_negato__") return;
      mostraLogin();
      if (e && e.message !== "__nessuna_sessione__") {
        erroreLogin("Sessione non ripristinata. Accedi di nuovo per continuare.");
      }
    }).then(function () {
      el("login-caricamento").hidden = true;
      el("login-moduli").hidden = false;
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", avvia);
  } else {
    avvia();
  }
})();
