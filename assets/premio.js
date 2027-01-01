/* "Spiegazione premio lordo": prepara le frasi con i numeri che si vedono nel calcolatore.
   I conti li fa app.js (window.infobandiCalcolo); la lettura la fa guida.js. */
window.infobandiSpiegaPremio=function(prima){ // prima: la situazione scelta in precedenza, se e' appena cambiata
  var c=window.infobandiCalcolo();
  var eur=new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR',useGrouping:'always'});
  function e(n){return eur.format(n)}
  function p(n){return (n*100).toLocaleString('it-IT',{maximumFractionDigits:2})+'%'}
  var PANNELLO='#calcolatore .calc > .panel';

  if(c.L<=0)return [{titolo:'Inserisci premio e situazione',dove:PANNELLO,frasi:[
    'Ci siamo quasi! Prima scrivi nella casella l’importo lordo del tuo premio.',
    'Poi, subito sotto, scegli la tua situazione: senza figli a carico, con figli a carico, oppure meno di 31 anni e senza figli a carico.',
    'Fatto? Tocca di nuovo Spiegazione premio lordo, e guardiamo insieme i numeri.']}];

  var tappe=[];

  tappe.push({titolo:'Il tuo premio lordo',dove:PANNELLO,frasi:[
    'Bene, vediamo insieme il tuo premio: '+e(c.L)+' lordi.',
    'Un promemoria veloce prima di partire: se quest’anno hai già versato altri soldi in welfare o ricevuto buoni spesa o carburante, ricordati di tenerne conto perché i limiti si sommano su tutto l’anno.',
    'La situazione che hai scelto è: '+c.situazioni[c.fig]+'.',
    ['Se invece hai figli a carico, oppure hai meno di 31 anni, scegli il pulsante giusto sotto l’importo: il limite dei fringe benefit cambia.',
     'Se invece non hai figli a carico, scegli il pulsante giusto sotto l’importo. Ce n’è uno anche per chi ha meno di 31 anni.',
     'Se invece hai figli a carico, oppure hai già compiuto 31 anni, scegli il pulsante giusto sotto l’importo.'][c.fig],
    'Lordo vuol dire prima di togliere contributi e tasse. Niente paura, te lo spiego passo passo.',
    'Puoi riceverlo in due modi: in busta paga, cioè cash, oppure in welfare. Diamo un’occhiata a tutti e due.']});

  var cash=[
    'Partiamo dal cash. Il tuo premio è di '+e(c.L)+'.',
    'Prima si tolgono i contributi INPS, '+p(c.inpsPct)+': sono '+e(c.inps)+'. Ma non sono soldi persi: vanno nella tua pensione.',
    'Ti resta l’imponibile, cioè la cifra su cui si calcola l’imposta: '+e(c.imponibile)+'.',
    'Poi si toglie l’imposta sostitutiva, '+p(c.impPct)+': sono '+e(c.imposta)+'.'];
  if(c.L>5000)cash.push('Occhio però: l’imposta agevolata vale per premi fino a 5.000,00 € l’anno. Il tuo è più alto, quindi il netto reale può essere più basso.');
  cash.push('Ed ecco quello che ti arriva in busta paga: '+e(c.cash)+' netti.');
  tappe.push({titolo:'Se scegli il cash',dove:'#t-cash',pausa:5,frasi:cash});

  var wel=['Passiamo al welfare. Qui non paghi né tasse né contributi. Tieni presente, però, che quella somma non viene versata per la tua pensione.'];
  if(c.bonus>0)wel.push(
    'La parte del tuo premio oltre la soglia di '+e(c.soglia)+' è di '+e(c.ecc)+'.',
    'E qui c’è una bella notizia: su questa parte hai un extra aziendale, '+p(c.bonusPct)+'. Sono '+e(c.bonus)+' in più per te.');
  else if(c.ecc>0)wel.push('Con i parametri che hai inserito, non c’è nessun extra aziendale.');
  else wel.push(
    'L’importo che hai scritto non supera la soglia di '+e(c.soglia)+', quindi qui non c’è nessun extra aziendale.',
    'Se è solo una parte del premio, prova a scrivere il premio intero: la soglia si conta sul totale.');
  wel.push('In totale hai '+e(c.wel)+' di welfare.');
  if(c.L>5000)wel.push('Occhio anche qui: il limite di 5.000,00 € l’anno vale pure per il premio convertito in welfare. Sulla parte oltre il limite puoi pagare le tasse, quindi chiedi conferma all’ufficio paghe.');
  tappe.push({titolo:'Se scegli il welfare',dove:'#t-wel',pausa:5,frasi:wel});

  var conf=['Allora, mettiamoli a confronto: '+e(c.cash)+' netti in busta paga, oppure '+e(c.wel)+' di welfare.'];
  if(c.diff>0.005)conf.push('Con il welfare ricevi '+e(c.diff)+' in più.');
  else if(c.diff<-0.005)conf.push('Con il cash ricevi '+e(-c.diff)+' in più.');
  else conf.push('Le due scelte si equivalgono: decidi tu quella che ti è più comoda.');
  conf.push('Ricorda solo una cosa: il welfare non è denaro in busta paga. Si usa per i beni e i servizi previsti dalla tua azienda.');
  tappe.push({titolo:'Il confronto',dove:'#verdict',frasi:conf});

  var cambiata=prima!==undefined, limitePrima=cambiata?c.limiti[prima]:c.limite, fringe;
  var oltre=Math.max(0,c.wel-c.limite), oltrePrima=Math.max(0,c.wel-limitePrima);
  if(cambiata){
    fringe=['Perfetto, rifacciamo il conto. Situazione scelta: '+c.situazioni[c.fig]+'.',
      c.limite===limitePrima?'Il limite resta di '+e(c.limite)+', quindi per te non cambia nulla.':'Il limite '+(c.limite>limitePrima?'sale':'scende')+' da '+e(limitePrima)+' a '+e(c.limite)+'.'];
    if(c.limite===limitePrima){if(oltre)fringe.push('Il tuo welfare supera questo limite di '+e(oltre)+'.')}
    else if(!oltre&&!oltrePrima)fringe.push('Per te non cambia nulla: il tuo welfare rientra nel limite in tutti e due i casi.');
    else if(!oltre)fringe.push('Ottimo! Prima superavi il limite di '+e(oltrePrima)+'. Adesso il tuo welfare ci rientra tutto.');
    else if(!oltrePrima)fringe.push('Prima rientravi nel limite. Adesso lo superi di '+e(oltre)+'.');
    else fringe.push('Adesso superi il limite di '+e(oltre)+'. Prima lo superavi di '+e(oltrePrima)+': sono '+e(Math.abs(oltrePrima-oltre))+(oltre<oltrePrima?' in meno.':' in più.'));
  }else{
    fringe=['Ci siamo quasi! Ultimo controllo: i fringe benefit. Hai indicato: '+c.situazioni[c.fig]+'. Quindi il tuo limite è di '+e(c.limite)+'.'];
    fringe.push(oltre?'Il tuo welfare supera questo limite di '+e(oltre)+'.':'Tutto a posto: il tuo welfare rientra nel limite.');
  }
  if(c.fig===2)fringe.push('Una cosa da sapere: il limite di 2.000,00 € per chi non ha ancora compiuto 31 anni vale per il 2027. Se li compi durante l’anno, chiedi conferma all’ufficio paghe.');
  if(oltre)fringe.push(
    'Niente paura: la parte che supera il limite resta comunque nel tuo welfare. Solo che non puoi più spenderla come fringe benefit.',
    'Ti do un’idea: se il piano welfare della tua azienda lo prevede, puoi usarla per '+(c.figli?'l’abbonamento ai mezzi pubblici, tuo e dei tuoi figli.':'il tuo abbonamento ai mezzi pubblici.'),
    c.figli?'Oppure per le spese scolastiche dei figli, per la baby-sitter, o per i buoni della mensa interna.':'Oppure per i buoni della mensa interna.',
    'E fai un giro sulla piattaforma welfare della tua azienda: magari trovi qualcosa che fa proprio al caso tuo.');
  if(!cambiata)fringe.push([
    'E se invece hai figli a carico, oppure hai meno di 31 anni? Nel 2027, in tutti e due i casi, il limite sale a 2.000,00 €.',
    'E se invece non hai figli a carico? Il limite è di 1.000,00 €. Ma se hai meno di 31 anni, nel 2027 resta di 2.000,00 €.',
    'E se invece hai già compiuto 31 anni e non hai figli a carico? Il limite scende a 1.000,00 €. Con figli a carico, resta di 2.000,00 €.'][c.fig],
    'Tocca il pulsante arancione giusto per te, e ti dico subito cosa cambia.');
  fringe.push(
    'Un ultimo consiglio da collega: questo calcolo è indicativo, quindi verifica sempre le condizioni del tuo accordo aziendale.',
    'Vuoi provare un altro importo? Scrivilo, tocca di nuovo Spiegazione premio lordo, e lo guardiamo insieme.');
  // "situazione" fa comparire nella guida i pulsanti per cambiare la scelta
  tappe.push({titolo:'Limite fringe benefit',dove:'#fringe',situazione:c.fig,frasi:fringe});

  return tappe;
};
