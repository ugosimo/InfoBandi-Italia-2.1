(function(){
  // Se la pagina viene mostrata dentro un altro sito, la nasconde e offre il link all'originale
  if(window.top!==window.self){
    document.body.textContent='';
    var p=document.createElement('p');p.style.padding='24px';p.style.fontFamily='system-ui,sans-serif';
    var a=document.createElement('a');a.href=location.href;a.target='_top';a.rel='noopener';a.textContent='Apri InfoBandi Italia nel suo sito ufficiale';
    p.appendChild(a);document.body.appendChild(p);return;
  }
  var $=function(id){return document.getElementById(id)};
  var eur=new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR',useGrouping:'always'});
  var fig=0; // 0 senza figli a carico, 1 con figli a carico, 2 meno di 31 anni senza figli
  var LIMITI=[1000,2000,2000], SITUAZIONI=['senza figli a carico','con figli a carico','meno di 31 anni, senza figli a carico'];
  function num(id,def){var v=parseFloat(String($(id).value).replace(',','.'));return isFinite(v)&&v>=0?v:def}
  function cent(n){return Math.round((n+Math.sign(n)*1e-9)*100)/100}
  function fmtPct(v){return v.toLocaleString('it-IT',{maximumFractionDigits:2})+'%'}
  function leggiParam(id,errId,nome,def,min,max,unita,nota){
    var el=$(id), err=$(errId), raw=String(el.value).trim(), avviso='';
    var fmt=function(x){return unita==='€'?eur.format(x):fmtPct(x)};
    var val=def;
    if(raw===''){
      avviso=nome+' vuota: per ora il calcolo usa '+fmt(def)+'. Inserisci un valore tra '+fmt(min)+' e '+fmt(max)+(nota?' ('+nota+')':'')+'.';
    }else{
      var n=parseFloat(raw.replace(',','.'));
      if(!isFinite(n)){
        avviso=nome+' non valida: per ora il calcolo usa '+fmt(def)+'. Inserisci un valore tra '+fmt(min)+' e '+fmt(max)+'.';
      }else if(n<min||n>max){
        val=Math.min(max,Math.max(min,n));
        avviso=nome+' fuori intervallo ('+fmt(min)+'–'+fmt(max)+')'+(nota?', '+nota:'')+': per ora il calcolo usa '+fmt(val)+'.';
      }else{
        val=n;
      }
    }
    if(avviso){el.setAttribute('aria-invalid','true');if(err){err.textContent=avviso;err.hidden=false}}
    else{el.removeAttribute('aria-invalid');if(err){err.textContent='';err.hidden=true}}
    return {val:val,avviso:avviso};
  }
  function rows(r){return r.map(function(x){return '<tr class="'+(x[2]||'')+'"><td>'+x[0]+'</td><td class="'+(x[3]||'')+'">'+x[1]+'</td></tr>'}).join('')}

  function calc(){
    var L=cent(num('premio',0));
    var pSoglia=leggiParam('p-soglia','err-soglia','Soglia bonus',1000,0,50000,'€');
    var pBonus=leggiParam('p-bonus','err-bonus','Percentuale extra welfare',15,0,100,'%');
    var pInps=leggiParam('p-inps','err-inps','Aliquota INPS',9.49,0,25,'%','tipico 9,19% o 9,49%');
    var pImp=leggiParam('p-imp','err-imp','Imposta sostitutiva',1,0,50,'%');
    var soglia=cent(pSoglia.val), bonusPct=pBonus.val/100, inpsPct=pInps.val/100, impPct=pImp.val/100;
    var inps=cent(L*inpsPct), imponibile=cent(L-inps), imposta=cent(imponibile*impPct), cash=cent(imponibile-imposta);
    var ecc=cent(Math.max(0,L-soglia)), bonus=cent(ecc*bonusPct), wel=cent(L+bonus), diff=cent(wel-cash);
    var avvisi=[pSoglia.avviso,pBonus.avviso,pInps.avviso,pImp.avviso].filter(Boolean);
    var pa=$('params-avviso');
    if(pa){
      pa.innerHTML=avvisi.length?'<div class="note warn"><strong>Controlla i parametri:</strong><br>'+avvisi.join('<br>')+'</div>':'';
    }
    $('soglia-txt').textContent=eur.format(soglia);
    $('rule-calc').textContent=ecc>0?'Eccedenza '+eur.format(ecc)+' × '+(bonusPct*100).toLocaleString('it-IT',{maximumFractionDigits:2})+'% = '+eur.format(bonus)+' di extra.':'Sotto la soglia non c’è nessun extra: aggiungi l’eccedenza per vederlo.';

    var v=$('verdict');
    // senza importo il riquadro del risultato e le tabelle non si vedono (classe "vuoto")
    if(L<=0){v.className='verdict vuoto';v.innerHTML=''}
    else if(diff>0.005){v.className='verdict';v.innerHTML='<p>Scegliendo il welfare ricevi in più</p><div class="big">'+eur.format(diff)+'</div><p>'+eur.format(wel)+' di welfare contro '+eur.format(cash)+' netti in busta paga.</p>'}
    else if(diff<-0.005){v.className='verdict cash';v.innerHTML='<p>Con questi parametri conviene il cash, che ti lascia in più</p><div class="big">'+eur.format(-diff)+'</div><p>'+eur.format(cash)+' netti contro '+eur.format(wel)+' di welfare.</p>'}
    else{v.className='verdict even';v.innerHTML='<p>Cash e welfare si equivalgono.</p>'}

    var max=Math.max(cash,wel,1);
    $('b-cash').style.width=(cash/max*100)+'%'; $('b-wel').style.width=(wel/max*100)+'%';
    $('v-cash').textContent=eur.format(cash); $('v-wel').textContent=eur.format(wel);

    $('t-cash').innerHTML='<caption>Se scegli il cash</caption>'+rows([
      ['Premio lordo',eur.format(L)],
      ['Contributi INPS ('+(inpsPct*100).toLocaleString('it-IT',{maximumFractionDigits:2})+'%)','− '+eur.format(inps),'','neg'],
      ['Imponibile',eur.format(imponibile)],
      ['Imposta sostitutiva ('+(impPct*100).toLocaleString('it-IT',{maximumFractionDigits:2})+'%)','− '+eur.format(imposta),'','neg'],
      ['Netto in busta paga',eur.format(cash),'tot']]);
    $('t-wel').innerHTML='<caption>Se scegli il welfare</caption>'+rows([
      ['Premio lordo',eur.format(L)],
      ['Eccedenza oltre '+eur.format(soglia),eur.format(ecc)],
      ['Extra aziendale ('+(bonusPct*100).toLocaleString('it-IT',{maximumFractionDigits:2})+'% sull’eccedenza)','+ '+eur.format(bonus)],
      ['Totale welfare',eur.format(wel),'tot']]);

    $('tetto').innerHTML=L>5000?'<div class="note warn"><strong>Il tuo premio supera 5.000 € lordi.</strong> Le agevolazioni hanno un limite di 5.000 € l’anno, sia in busta paga sia in welfare: sulla parte che lo supera puoi pagare più tasse. Questo calcolo non ne tiene conto, quindi chiedi conferma all’ufficio paghe.</div>':'';

    var limit=LIMITI[fig], f=$('fringe');
    if(L>0){
      if(wel>limit){f.innerHTML='<div class="note warn"><div class="exc-label">Eccedenza oltre il limite fringe benefit</div><div class="exc-big">'+eur.format(cent(wel-limit))+'</div>Controllo fringe benefit: il totale welfare ('+eur.format(wel)+') supera il limite di '+eur.format(limit)+'. Questa parte resta comunque nel tuo welfare, ma non puoi più spenderla come fringe benefit.</div>'}
      else{f.innerHTML='<div class="note">Controllo fringe benefit: sei entro il limite di '+eur.format(limit)+' ('+SITUAZIONI[fig]+').</div>'}
      if(fig===2)f.innerHTML+='<div class="note">Il limite di 2.000 € per chi non ha ancora compiuto 31 anni vale per il 2027. La legge non precisa a quale data si conta l’età: se li compi durante l’anno, chiedi conferma all’ufficio paghe.</div>';
    } else f.innerHTML='';
    return {L:L,cash:cash,wel:wel,diff:diff,inps:inps,inpsPct:inpsPct,imponibile:imponibile,imposta:imposta,impPct:impPct,soglia:soglia,ecc:ecc,bonus:bonus,bonusPct:bonusPct,limite:limit,limiti:LIMITI,situazioni:SITUAZIONI,fig:fig,figli:fig===1};
  }

  function chiudiTastiera(el){
    calc();
    if(el&&el.blur)el.blur();
    if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();
    if(el&&el.id==='premio'&&num('premio',0)>0){
      setTimeout(function(){
        var v=$('verdict');
        if(v&&v.getBoundingClientRect().top>window.innerHeight*0.72){
          v.scrollIntoView({behavior:'smooth',block:'nearest'});
        }
      },120);
    }
  }
  var calcForm=$('calc-form');
  if(calcForm){
    calcForm.addEventListener('submit',function(ev){
      ev.preventDefault();
      chiudiTastiera($('premio'));
    });
  }
  ['premio','p-soglia','p-bonus','p-inps','p-imp'].forEach(function(id){
    var el=$(id);
    el.addEventListener('input',calc);
    el.addEventListener('change',calc);
    el.addEventListener('keydown',function(ev){
      if(ev.key==='Enter'||ev.keyCode===13){
        ev.preventDefault();
        chiudiTastiera(el);
      }
    });
  });
  document.querySelectorAll('.seg button').forEach(function(b){
    b.addEventListener('click',function(){
      fig=+b.dataset.fig;
      document.querySelectorAll('.seg button').forEach(function(x){x.setAttribute('aria-pressed',x===b)});
      calc();
    });
  });
  calc();
  window.infobandiCalcolo=calc; // usato dalla spiegazione vocale (premio.js)

  var tt=$('totop');
  function onScroll(){tt.classList.toggle('show',window.scrollY>500)}
  window.addEventListener('scroll',onScroll,{passive:true});onScroll();

  var copiaB=$('copia-email');
  if(copiaB){
    var copiaTimer=0, copiaLabel=copiaB.textContent;
    function mostraCopiata(){
      copiaB.textContent='Copiata!';copiaB.classList.add('copiata');
      clearTimeout(copiaTimer);
      copiaTimer=setTimeout(function(){copiaB.textContent=copiaLabel;copiaB.classList.remove('copiata')},2200);
    }
    copiaB.addEventListener('click',function(){
      var addr=copiaB.dataset.email||'';
      if(navigator.clipboard&&navigator.clipboard.writeText){
        navigator.clipboard.writeText(addr).then(mostraCopiata,fallbackCopia);
      } else fallbackCopia();
      function fallbackCopia(){
        var ta=document.createElement('textarea');
        ta.value=addr;ta.setAttribute('readonly','');ta.style.position='fixed';ta.style.opacity='0';
        document.body.appendChild(ta);ta.select();
        try{if(document.execCommand('copy'))mostraCopiata()}catch(e){}
        document.body.removeChild(ta);
      }
    });
  }

  // Pulsante discreto "Salva sul telefono" (senza Service Worker né cookie)
  var salvaWrap=$('salva-wrap'), salvaBtn=$('salva-btn'), salvaGuida=$('salva-guida'), salvaTesto=$('salva-testo'), salvaChiudi=$('salva-chiudi');
  if(salvaWrap&&salvaBtn&&salvaGuida&&salvaTesto){
    var giaApp=(window.matchMedia&&window.matchMedia('(display-mode: standalone)').matches)||window.navigator.standalone===true;
    var promptSalva=null;
    if(giaApp){salvaWrap.hidden=true}
    function testoIstruzioni(){
      var ua=navigator.userAgent||'';
      if(/iPad|iPhone|iPod/i.test(ua))return 'Su iPhone/iPad: tocca Condividi (quadratino con freccia in su) e poi «Aggiungi alla schermata Home».';
      if(/Android/i.test(ua))return 'Su Android: tocca i tre puntini (⋮) in alto a destra e poi «Aggiungi alla schermata Home» (o «Installa app»).';
      return 'Per salvarla sul telefono aprila da Android o iPhone, oppure su PC usa la stella (Ctrl+D) o l’icona nella barra indirizzi.';
    }
    function chiudiGuidaSalva(){salvaGuida.hidden=true;salvaBtn.setAttribute('aria-expanded','false')}
    function apriGuidaSalva(){salvaTesto.textContent=testoIstruzioni();salvaGuida.hidden=false;salvaBtn.setAttribute('aria-expanded','true')}
    window.addEventListener('beforeinstallprompt',function(ev){
      ev.preventDefault();
      promptSalva=ev;
    });
    window.addEventListener('appinstalled',function(){
      promptSalva=null;
      chiudiGuidaSalva();
      salvaWrap.hidden=true;
    });
    salvaBtn.addEventListener('click',function(){
      if(promptSalva){
        var p=promptSalva;promptSalva=null;
        p.prompt();
        if(p.userChoice&&p.userChoice.then){
          p.userChoice.then(function(r){if(r&&r.outcome==='accepted')salvaWrap.hidden=true;else apriGuidaSalva()});
        }
        return;
      }
      if(salvaGuida.hidden)apriGuidaSalva();else chiudiGuidaSalva();
    });
    if(salvaChiudi)salvaChiudi.addEventListener('click',chiudiGuidaSalva);
  }
})();
