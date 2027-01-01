/* Bacheca interattiva Bonus e bandi LIVE.
   Legge window.INFOBANDI_BANDI (generato in sola lettura da Scadenzario via aggiorna_bandi.py). */
(function(){
  var listaEl=document.getElementById('bandi-lista');
  if(!listaEl)return;

  var dati=window.INFOBANDI_BANDI||{aggiornato:'',bandi:[]};
  var contatoreEl=document.getElementById('bandi-contatore');
  var aggiornatoEl=document.getElementById('bandi-aggiornato');
  var cercaEl=document.getElementById('bandi-cerca');
  var bollettinoEl=document.getElementById('bandi-bollettino');
  var tickerEl=document.querySelector('#bandi .ticker-move');

  var filtroStato='attivi'; // 'attivi' | 'in_arrivo' | 'tutti'
  var filtroArea='tutte';   // 'tutte' | 'Nazionale' | 'Umbria' | 'Toscana'

  function oggiLocale(){
    var d=new Date();
    return new Date(d.getFullYear(),d.getMonth(),d.getDate());
  }
  function parseISO(iso){
    if(!iso)return null;
    var p=iso.split('-');
    if(p.length!==3)return null;
    return new Date(+p[0],+p[1]-1,+p[2]);
  }
  function diffGiorni(iso){
    var target=parseISO(iso);
    if(!target)return null;
    return Math.round((target.getTime()-oggiLocale().getTime())/86400000);
  }
  function urlSicuro(u){
    return typeof u==='string'&&/^https?:\/\//i.test(u)?u:'';
  }
  function el(tag,classe,testo){
    var n=document.createElement(tag);
    if(classe)n.className=classe;
    if(testo!==undefined&&testo!==null)n.textContent=testo;
    return n;
  }

  function classifica(b){
    var gg=diffGiorni(b.data);
    var cat='aperto', badge='Aperto', badgeCls='aperto', scadTxt='', urgente=false;

    if(b.stato==='scaduto'){
      cat='scaduto'; badge='Scaduto'; badgeCls='scaduto';
      scadTxt=b.dataLabel?'Chiuso il '+b.dataLabel:'Bando chiuso';
    }else if(b.stato==='scadenza'){
      if(gg!==null&&gg<0){
        cat='scaduto'; badge='Scaduto'; badgeCls='scaduto';
        scadTxt='Scaduto il '+b.dataLabel;
      }else if(gg!==null&&gg<=14){
        cat='attivi'; urgente=true; badgeCls='urgente';
        badge=gg===0?'Scade oggi':gg===1?'Scade domani':'Scade tra '+gg+' gg';
        scadTxt='Scadenza: '+b.dataLabel;
      }else{
        cat='attivi'; badge='Aperto'; badgeCls='aperto';
        scadTxt=b.dataLabel?'Scadenza: '+b.dataLabel+(gg!==null?' ('+gg+' giorni)':''):'Scadenza da verificare';
      }
    }else if(b.stato==='aperto'){
      cat='attivi'; badge='Finestra attiva'; badgeCls='aperto';
      scadTxt=b.dataLabel?'Aperto / rif. '+b.dataLabel+' · verifica scadenza sul sito':'Finestra aperta · verifica scadenza sul sito';
    }else if(b.stato==='promemoria'){
      if(gg!==null&&gg<-45){
        cat='scaduto'; badge='Archiviato'; badgeCls='scaduto';
        scadTxt=b.dataLabel?'Rif. '+b.dataLabel:'Promemoria passato';
      }else{
        cat='attivi'; badge='Promemoria'; badgeCls='promemoria';
        scadTxt=b.dataLabel?'Riferimento: '+b.dataLabel:'Promemoria utile';
      }
    }else if(b.stato==='in_arrivo'){
      cat='in_arrivo'; badge='In arrivo'; badgeCls='in_arrivo';
      if(gg!==null&&gg<0){
        badge='Verifica apertura';
        scadTxt='Apertura stimata: '+b.dataLabel+' (in attesa di verifica)';
      }else{
        scadTxt=b.dataLabel?'Apertura attesa: '+b.dataLabel+' (stima)':'Apertura prevista prossimamente';
      }
    }else if(b.stato==='annunciato'){
      cat='in_arrivo'; badge='Annunciato'; badgeCls='annunciato';
      scadTxt='Bando non ancora pubblicato · data da definire';
    }

    var ordine=0;
    if(cat==='attivi'&&urgente)ordine=0;
    else if(cat==='attivi'&&b.stato==='scadenza')ordine=1;
    else if(cat==='attivi'&&b.stato==='aperto')ordine=2;
    else if(cat==='attivi')ordine=3;
    else if(cat==='in_arrivo'&&b.stato==='in_arrivo')ordine=4;
    else if(cat==='in_arrivo')ordine=5;
    else ordine=6;

    return {b:b,gg:gg,cat:cat,badge:badge,badgeCls:badgeCls,scadTxt:scadTxt,urgente:urgente,ordine:ordine};
  }

  var voci=(dati.bandi||[]).map(classifica).sort(function(x,y){
    if(x.ordine!==y.ordine)return x.ordine-y.ordine;
    if(x.cat==='scaduto'&&y.cat==='scaduto'){
      return (y.b.data||'').localeCompare(x.b.data||'');
    }
    var ax=x.b.data||'9999-12-31', ay=y.b.data||'9999-12-31';
    if(ax!==ay)return ax.localeCompare(ay);
    return x.b.titolo.localeCompare(y.b.titolo,'it');
  });

  if(aggiornatoEl&&dati.aggiornato){
    aggiornatoEl.textContent='Aggiornato al '+dati.aggiornato;
  }

  function renderBollettino(){
    if(!bollettinoEl)return;
    var bol=dati.bollettino;
    if(!bol||(!((bol.inBreve||[]).length)&&!((bol.aggiornamenti||[]).length))){
      bollettinoEl.hidden=true;return;
    }
    bollettinoEl.textContent='';
    bollettinoEl.hidden=false;

    var head=el('div','bollettino-head');
    head.appendChild(el('strong','','Ultimo bollettino'));
    if(bol.data)head.appendChild(el('span','bollettino-data',bol.data));
    bollettinoEl.appendChild(head);
    if(bol.focus)bollettinoEl.appendChild(el('p','bollettino-focus',bol.focus));

    if((bol.inBreve||[]).length){
      var ul=el('ul','bollettino-breve');
      bol.inBreve.forEach(function(txt){ul.appendChild(el('li','',txt))});
      bollettinoEl.appendChild(ul);
    }

    if((bol.aggiornamenti||[]).length){
      var det=el('details','bollettino-agg');
      det.appendChild(el('summary','','Aggiornamenti ('+bol.aggiornamenti.length+')'));
      var box=el('div','bollettino-agg-lista');
      bol.aggiornamenti.forEach(function(it){
        var row=el('div','bollettino-agg-item');
        if(it.titolo)row.appendChild(el('b','',it.titolo));
        if(it.testo)row.appendChild(el('span','',it.testo));
        var href=urlSicuro(it.link);
        if(href){
          var a=el('a','','Leggi l’avviso ufficiale ↗');
          a.href=href;a.target='_blank';a.rel='noopener';
          row.appendChild(el('br'));
          row.appendChild(a);
        }
        box.appendChild(row);
      });
      det.appendChild(box);
      bollettinoEl.appendChild(det);
    }
  }

  // Aggiorna la barra scorrevole NEWS con i bandi attivi e in arrivo
  function aggiornaTicker(){
    if(!tickerEl)return;
    var att=voci.filter(function(v){return v.cat==='attivi'});
    var arr=voci.filter(function(v){return v.cat==='in_arrivo'});
    var msgs=[];
    att.slice(0,4).forEach(function(v){
      var pref=v.urgente?'⏳ ':'🟢 ';
      var tail=v.b.dataLabel?' ('+v.b.dataLabel+')':'';
      msgs.push(pref+v.b.titolo+tail);
    });
    if(msgs.length<3){
      arr.slice(0,2).forEach(function(v){
        msgs.push('📌 In arrivo: '+v.b.titolo);
      });
    }
    if(!msgs.length)msgs.push('🔔 Consulta la bacheca bandi aggiornata per famiglie e lavoratori');
    tickerEl.textContent='';
    msgs.concat(msgs).forEach(function(t){tickerEl.appendChild(el('span','',t))});
  }

  function creaScheda(v){
    var b=v.b;
    var card=el('article','bando-card'+(v.urgente?' urgente':'')+(v.cat==='scaduto'?' scaduto':''));

    var top=el('div','bando-top');
    top.appendChild(el('span','bando-badge '+v.badgeCls,v.badge));
    if(b.territorio||b.area){
      var areaCls=b.area?' area-'+b.area.toLowerCase().replace(/[^a-z0-9]+/g,''):'';
      top.appendChild(el('span','bando-area'+areaCls,b.territorio||b.area));
    }
    card.appendChild(top);

    card.appendChild(el('h3','',b.titolo));
    if(b.ente)card.appendChild(el('p','bando-ente',b.ente));
    if(v.scadTxt)card.appendChild(el('p','bando-scad'+(v.urgente?' urgente':''),v.scadTxt));

    if(b.note){
      var det=el('details','bando-dettagli');
      det.appendChild(el('summary','','Dettagli e requisiti'));
      det.appendChild(el('p','',b.note));
      card.appendChild(det);
    }

    var azioni=el('div','bando-azioni');
    var href=urlSicuro(b.link);
    if(href){
      var a=el('a','bando-link','Fonte ufficiale ↗');
      a.href=href;a.target='_blank';a.rel='noopener';
      azioni.appendChild(a);
    }else{
      azioni.appendChild(el('span','bando-no-link','Link non ancora pubblicato'));
    }
    if(b.segnalato){
      azioni.appendChild(el('span','bando-seg-data','Segnalato il '+b.segnalato));
    }
    card.appendChild(azioni);
    return card;
  }

  function render(){
    var q=(cercaEl?cercaEl.value:'').trim().toLowerCase();
    var filtrati=voci.filter(function(v){
      if(filtroStato==='attivi'&&v.cat!=='attivi')return false;
      if(filtroStato==='in_arrivo'&&v.cat!=='in_arrivo')return false;
      if(filtroArea!=='tutte'&&v.b.area!==filtroArea)return false;
      if(q){
        var hay=(v.b.titolo+' '+v.b.ente+' '+v.b.territorio+' '+v.b.note).toLowerCase();
        if(hay.indexOf(q)<0)return false;
      }
      return true;
    });

    var nAttivi=voci.filter(function(v){return v.cat==='attivi'}).length;
    var nArrivo=voci.filter(function(v){return v.cat==='in_arrivo'}).length;
    if(contatoreEl){
      contatoreEl.textContent=filtrati.length+' '+(filtrati.length===1?'bando mostrato':'bandi mostrati')+' ('+nAttivi+' attivi · '+nArrivo+' in arrivo)';
    }

    listaEl.textContent='';
    if(!filtrati.length){
      listaEl.appendChild(el('div','bandi-vuoto','Nessun bando corrisponde ai filtri scelti. Prova a selezionare «Tutti» o a cambiare territorio.'));
      return;
    }
    filtrati.forEach(function(v){listaEl.appendChild(creaScheda(v))});
  }

  document.querySelectorAll('.bandi-seg button').forEach(function(btn){
    btn.addEventListener('click',function(){
      filtroStato=btn.dataset.stato;
      document.querySelectorAll('.bandi-seg button').forEach(function(x){x.setAttribute('aria-pressed',x===btn)});
      render();
    });
  });
  document.querySelectorAll('.bandi-area button').forEach(function(btn){
    btn.addEventListener('click',function(){
      filtroArea=btn.dataset.area;
      document.querySelectorAll('.bandi-area button').forEach(function(x){x.setAttribute('aria-pressed',x===btn)});
      render();
    });
  });
  if(cercaEl){
    cercaEl.addEventListener('input',render);
    cercaEl.addEventListener('keydown',function(ev){
      if(ev.key==='Enter'||ev.keyCode===13){
        ev.preventDefault();
        render();
        cercaEl.blur();
      }
    });
  }

  renderBollettino();
  aggiornaTicker();
  render();
})();
