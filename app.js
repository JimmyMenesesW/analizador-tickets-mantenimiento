const examplesNode = document.getElementById('examples');
const examples = examplesNode ? JSON.parse(examplesNode.textContent) : { valid: '', invalid: '' };
const input = document.getElementById('ticketText');
const fileInput = document.getElementById('fileInput');
const dropZone = document.getElementById('dropZone');
const resultBox = document.getElementById('resultBox');
const jsonOutput = document.getElementById('jsonOutput');
const copyButton = document.getElementById('copyJson');

document.getElementById('validExample').addEventListener('click', () => { input.value = examples.valid; input.focus(); });
document.getElementById('useShownExample').addEventListener('click', () => { input.value = examples.valid; input.focus(); });
document.getElementById('invalidExample').addEventListener('click', () => { input.value = examples.invalid; input.focus(); });
document.getElementById('clearInput').addEventListener('click', () => { input.value = ''; fileInput.value = ''; document.getElementById('fileName').textContent = 'Formato admitido: .TXT · Un ticket por archivo'; input.focus(); });
document.getElementById('analyzeButton').addEventListener('click', analyze);
copyButton.addEventListener('click', async () => { await navigator.clipboard.writeText(jsonOutput.textContent); copyButton.textContent = 'Copiado'; setTimeout(() => { copyButton.textContent = 'Copiar JSON'; }, 1800); });

for (const tab of document.querySelectorAll('.tab')) {
  tab.addEventListener('click', () => {
    for (const other of document.querySelectorAll('.tab')) {
      const active = other === tab;
      other.classList.toggle('active', active);
      other.setAttribute('aria-selected', String(active));
      document.getElementById('panel-' + other.dataset.panel).hidden = !active;
    }
  });
}

fileInput.addEventListener('change', () => { if (fileInput.files[0]) loadFile(fileInput.files[0]); });
for (const eventName of ['dragenter', 'dragover']) dropZone.addEventListener(eventName, event => { event.preventDefault(); dropZone.classList.add('dragging'); });
for (const eventName of ['dragleave', 'drop']) dropZone.addEventListener(eventName, event => { event.preventDefault(); dropZone.classList.remove('dragging'); });
dropZone.addEventListener('drop', event => { const file = event.dataTransfer.files[0]; if (file) loadFile(file); });

async function loadFile(file) {
  if (!file.name.toLowerCase().endsWith('.txt')) { showMessage('El archivo debe tener extensión .txt.', false); return; }
  if (file.size > 64000) { showMessage('El archivo supera el límite de 64 KB.', false); return; }
  input.value = await file.text();
  document.getElementById('fileName').textContent = `Archivo cargado: ${file.name}`;
  await analyze();
}

function showMessage(message, valid, stage = '') {
  resultBox.className = `result-card ${valid ? 'success' : 'failure'}`;
  resultBox.innerHTML = `<span class="result-symbol">${valid ? '✓' : '!'}</span><div><span class="result-kicker">${valid ? 'ANÁLISIS COMPLETO' : 'REVISIÓN NECESARIA'}${stage ? ' · ' + stage : ''}</span><h3>${valid ? 'Ticket válido' : 'Ticket inválido'}</h3><p></p></div>`;
  resultBox.querySelector('p').textContent = message;
}

async function analyze() {
  const button = document.getElementById('analyzeButton');
  button.disabled = true;
  button.textContent = 'Analizando...';
  try {
    const result = analyzeTicket(input.value);
    const stageNames = { input: 'Entrada', lexical: 'Léxico', syntactic: 'Sintaxis', semantic: 'Semántica' };
    showMessage(result.message, result.valid, stageNames[result.stage] || '');
    renderStages(result);
    renderTokenDetails(result.all_tokens);
    renderSyntaxTree(result.tokens, Boolean(result.syntax));
    renderSemanticTree(result.tokens, result.semantic, Boolean(result.syntax));
    jsonOutput.textContent = result.valid ? JSON.stringify(result.data, null, 2) : 'La salida JSON está disponible para tickets válidos.';
    copyButton.disabled = !result.valid;
    document.getElementById('step-result').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    showMessage(error.message, false);
  } finally {
    button.disabled = false;
    button.innerHTML = 'Analizar ticket <span>→</span>';
  }
}

function automatonModel(token) {
  const fixed = {
    ID_TICKET: { states: ['q0', 'q1', 'q2', 'q3', 'q4'], start: 'q0', accept: ['q4'], transitions: [['q0','TK-','q1'],['q1','D','q2'],['q2','D','q3'],['q3','D','q4']], note: 'TK- representa las tres transiciones literales T, K y guion; D = {0,…,9}.' },
    ID_EQUIPO: { states: ['q0', 'q1', 'q2', 'q3', 'q4'], start: 'q0', accept: ['q4'], transitions: [['q0','EQ-','q1'],['q1','D','q2'],['q2','D','q3'],['q3','D','q4']], note: 'EQ- representa las tres transiciones literales E, Q y guion; D = {0,…,9}.' },
    FECHA: { states: Array.from({length: 11}, (_,i)=>`q${i}`), start: 'q0', accept: ['q10'], transitions: [...Array.from({length:4},(_,i)=>[`q${i}`,'D',`q${i+1}`]),['q4','-', 'q5'],['q5','D','q6'],['q6','D','q7'],['q7','-','q8'],['q8','D','q9'],['q9','D','q10']], note: 'D = {0,…,9}. El formato es AAAA-MM-DD; la existencia real del día/mes se valida en la etapa semántica.' },
    USUARIO: { states:['q0','q1','q2'], start:'q0', accept:['q1'], transitions:[['q0','Letra','q1'],['q1','Letra','q1'],['q1','_','q2'],['q2','Letra','q1']], note:'Letra = {A–Z, a–z}. No acepta guion bajo al final ni dos guiones bajos seguidos.' },
    TIPO_EQUIPO: { states:['q0','q1','q2'], start:'q0', accept:['q1'], transitions:[['q0','Alfanumérico','q1'],['q1','Alfanumérico','q1'],['q1','_','q2'],['q2','Alfanumérico','q1']], note:'Alfanumérico = {A–Z, a–z, 0–9}. El mismo patrón se usa para UBICACION.' },
    UBICACION: { states:['q0','q1','q2'], start:'q0', accept:['q1'], transitions:[['q0','Alfanumérico','q1'],['q1','Alfanumérico','q1'],['q1','_','q2'],['q2','Alfanumérico','q1']], note:'Alfanumérico = {A–Z, a–z, 0–9}. El mismo patrón se usa para TIPO_DE_EQUIPO.' },
    DETALLE_PROBLEMA: { states:['q0','q1'], start:'q0', accept:['q1'], transitions:[['q0','[a-z_]','q1'],['q1','[a-z_]','q1']], note:'Acepta una o más letras minúsculas o guion bajo, según la expresión regular [a-z_]+.' },
  };
  if (fixed[token.token]) return fixed[token.token];
  const values = token.token === 'AREA' ? ['Administracion','Contabilidad','Recursos_Humanos','Ventas','Logistica'] : token.token === 'TIPO_ATENCION' ? ['soporte','mantenimiento'] : token.token === 'PRIORIDAD' ? ['baja','media','alta'] : [token.lexeme];
  return { states:['q0','q1'], start:'q0', accept:['q1'], transitions:values.map(value=>['q0',value,'q1']), note:'Cada rótulo abrevia la ruta carácter por carácter para una palabra completa del conjunto finito indicado.' };
}

function automatonSvg(model, mode) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 560 170');svg.setAttribute('role','img');svg.setAttribute('aria-label',`${mode} del patrón del token`);
  const ns='http://www.w3.org/2000/svg';const add=(tag,attrs,label)=>{const el=document.createElementNS(ns,tag);for(const [k,v]of Object.entries(attrs))el.setAttribute(k,String(v));if(label!==undefined)el.textContent=label;svg.append(el);};
  const states=model.states;const y=85;const gap=Math.min(105,480/Math.max(1,states.length-1));const startX=45;const xOf=i=>startX+i*gap;
  add('text',{x:5,y:y+4,'font-size':11,fill:'#243e60'},'Inicio');add('line',{x1:32,y1:y,x2:xOf(0)-24,y2:y,stroke:'#243e60','stroke-width':2});add('polygon',{points:`${xOf(0)-25},${y-5} ${xOf(0)-25},${y+5} ${xOf(0)-18},${y}`,fill:'#243e60'});
  states.forEach((state,i)=>{const x=xOf(i);const accepting=model.accept.includes(state);if(accepting)add('circle',{cx:x,cy:y,r:24,fill:'none',stroke:'#28a36a','stroke-width':2});add('circle',{cx:x,cy:y,r:19,fill:accepting?'#e1f5e8':'#e8f1ff',stroke:'#34506e','stroke-width':2});add('text',{x,y:y+4,'text-anchor':'middle','font-size':11,fill:'#172b43'},state);});
  const stateIndex=Object.fromEntries(states.map((s,i)=>[s,i]));
  const pairCounts=new Map();
  for(const [from,,to] of model.transitions){const key=`${from}->${to}`;pairCounts.set(key,(pairCounts.get(key)||0)+1);}
  const pairOffsets=new Map();
  model.transitions.forEach(([from,symbol,to])=>{
    const a=xOf(stateIndex[from]),b=xOf(stateIndex[to]),label=String(symbol);
    if(from===to){
      const loopIndex=pairOffsets.get(`${from}->${to}`)||0;pairOffsets.set(`${from}->${to}`,loopIndex+1);
      const lift=42+loopIndex*18;
      add('path',{d:`M ${a-14} ${y-15} C ${a-34} ${y-lift}, ${a+34} ${y-lift}, ${a+14} ${y-15}`,fill:'none',stroke:'#34506e','stroke-width':1.6});
      add('text',{x:a,y:y-lift+7,'text-anchor':'middle','font-size':10,fill:'#183a66'},label);
      return;
    }
    const key=`${from}->${to}`,count=pairCounts.get(key)||1,index=pairOffsets.get(key)||0;pairOffsets.set(key,index+1);
    const centered=index-(count-1)/2,curve=centered*22;
    const labelText=label.length>28?`${label.slice(0,25)}…`:label;
    if(count>1){
      const controlY=y-32-Math.abs(centered)*12;
      add('path',{d:`M ${a+19} ${y-5} Q ${(a+b)/2} ${controlY} ${b-21} ${y-5}`,fill:'none',stroke:'#34506e','stroke-width':1.4});
      add('polygon',{points:`${b-25},${y-8} ${b-16},${y-5} ${b-24},${y-1}`,fill:'#34506e'});
      add('text',{x:(a+b)/2,y:controlY-4,'text-anchor':'middle','font-size':9,fill:'#183a66'},labelText);
    }else{
      add('line',{x1:a+20,y1:y,x2:b-24,y2:y,stroke:'#34506e','stroke-width':1.5});
      add('polygon',{points:`${b-26},${y-4} ${b-26},${y+4} ${b-20},${y}`,fill:'#34506e'});
      add('text',{x:(a+b)/2,y:y-12+curve,'text-anchor':'middle','font-size':9,fill:'#183a66'},labelText);
    }
  });
  return svg;
}

function renderAutomatonPanel(token, mode) {
  const model=automatonModel(token);const box=document.createElement('div');box.className=`diagram-box automaton-${mode.toLowerCase()}`;
  const heading=document.createElement('h5');heading.textContent=mode==='AFND'?'AFND · Autómata finito no determinista':'AFD · Autómata finito determinista';box.append(heading,automatonSvg(model,mode));
  const details=document.createElement('details');details.className='transition-details';const summary=document.createElement('summary');summary.textContent='Estados, alfabeto y tabla de transiciones';details.append(summary);
  const info=document.createElement('p');info.className='automaton-note';info.textContent=`Estados: ${model.states.join(', ')} · Inicial: ${model.start} · Aceptación: ${model.accept.join(', ')}. ${model.note}`;details.append(info);
  const table=document.createElement('table');table.className='transition-table';table.innerHTML='<thead><tr><th>Desde</th><th>Símbolo / entrada</th><th>Hacia</th></tr></thead>';const tbody=document.createElement('tbody');
  model.transitions.forEach(([from,symbol,to])=>{const tr=document.createElement('tr');for(const value of [from,symbol,to]){const td=document.createElement('td');td.textContent=value;tr.append(td);}tbody.append(tr);});table.append(tbody);details.append(table);box.append(details);return box;
}

function renderTokenDetails(tokens) {
  const container = document.getElementById('tokenDetails');
  container.replaceChildren();
  container.classList.toggle('empty-panel', !tokens.length);
  if (!tokens.length) { container.textContent = 'No hay tokens completos. Corrige la entrada y vuelve a analizar.'; return; }
  tokens.forEach((token, index) => {
    const card = document.createElement('article'); card.className = 'token-detail';
    const title = document.createElement('h4'); title.textContent = `${String(index + 1).padStart(2, '0')} · ${token.field.toUpperCase()}`;
    const badge = document.createElement('span'); badge.className = 'token-badge'; badge.textContent = token.token; title.append(badge);
    const meta = document.createElement('div'); meta.className = 'token-meta';
    const value = document.createElement('p'); value.innerHTML = '<strong>Valor:</strong> '; value.append(document.createTextNode(token.lexeme));
    const location = document.createElement('p'); location.textContent = `Línea ${token.line}, columna ${token.column}`;
    meta.append(value, location);
    const regex = document.createElement('div'); regex.className = 'regex-line'; regex.textContent = `Expresión regular de ${token.token}: ${token.pattern}`;
    const diagrams = document.createElement('div'); diagrams.className = 'automata-grid';
    diagrams.append(renderAutomatonPanel(token,'AFND'),renderAutomatonPanel(token,'AFD'));
    const path = document.createElement('p'); path.className = 'tree-path'; path.textContent = `Reconocimiento léxico: ${token.token} → ${token.lexeme}`;
    card.append(title, meta, regex, diagrams, path); container.append(card);
  });
}

function renderSyntaxTree(tokens, validSyntax) {
  const tree = document.getElementById('syntaxTree'); tree.replaceChildren();
  tree.classList.toggle('empty-panel', !validSyntax);
  if (!validSyntax) { tree.textContent = 'El árbol completo se muestra cuando la sintaxis es válida.'; return; }
  renderGeneralTree(tree, 'SINTÁCTICO GENERAL', tokens.map(token => ({label:`${token.field.toUpperCase()}: ${token.lexeme}`, state:'ok'})));
}

function renderSemanticTree(tokens, checks, validSyntax) {
  const tree = document.getElementById('semanticTree'); tree.replaceChildren();
  tree.classList.toggle('empty-panel', !validSyntax);
  if (!validSyntax) { tree.textContent = 'Se genera cuando el ticket tiene una estructura sintáctica válida.'; return; }
  const statusFor = rule => checks.find(check => check.rule === rule)?.ok;
  const fields = tokens.map(token => {
    let state = 'ok';
    if (token.field === 'fecha_de_apertura' && statusFor('Fecha existente') === false) state = 'error';
    if (token.field === 'prioridad' && statusFor('Prioridad base del área') === false) state = 'error';
    return {label:`${token.field.toUpperCase()}: ${token.lexeme}`,state};
  });
  renderGeneralTree(tree, 'SEMÁNTICO GENERAL', fields);
  const note = document.createElement('p'); note.className = 'tree-note';
  note.textContent = checks.length ? checks.map(check => `${check.ok ? '✓' : '✕'} ${check.rule}: ${check.detail}`).join(' · ') : 'Sin reglas semánticas para mostrar.';
  tree.append(note);
}

function renderGeneralTree(container, rootLabel, children) {
  const diagram = document.createElement('div'); diagram.className = 'general-tree';
  const root = document.createElement('div'); root.className = 'general-tree-root'; root.textContent = rootLabel;
  const edges = document.createElement('div'); edges.className = 'general-tree-edges';
  children.forEach(() => { const edge = document.createElement('span'); edge.className = 'general-tree-edge'; edges.append(edge); });
  const nodes = document.createElement('div'); nodes.className = 'general-tree-nodes';
  children.forEach(child => { const node = document.createElement('div'); node.className = `general-tree-node ${child.state}`; node.textContent = child.label; nodes.append(node); });
  diagram.append(root, edges, nodes); container.append(diagram);
}

function renderStages(result) {
  const lexical = document.getElementById('lexicalContent');
  const syntax = document.getElementById('syntaxContent');
  const semantic = document.getElementById('semanticContent');
  if (result.tokens.length) {
    lexical.className = 'stage-content';
    lexical.innerHTML = '<div class="token-list"></div>';
    const list = lexical.querySelector('.token-list');
    for (const token of result.tokens) {
      const row = document.createElement('div');
      row.className = 'token-row';
      const name = document.createElement('b'); name.textContent = token.token;
      const value = document.createElement('span'); value.textContent = token.lexeme;
      row.append(name, value); list.append(row);
    }
  } else {
    lexical.className = 'stage-content muted';
    lexical.textContent = result.stage === 'lexical' ? 'El analizador encontró un carácter o valor no reconocido.' : 'No hay tokens completos para mostrar.';
  }
  syntax.className = 'stage-content ' + (result.syntax ? 'positive' : 'muted');
  syntax.textContent = result.syntax ? `✓ La regla inicial se cumplió. Se reconocieron ${result.syntax.fields} valores en el orden esperado.` : 'La estructura completa no se pudo validar.';
  if (result.semantic.length) {
    semantic.className = 'stage-content';
    semantic.innerHTML = '<ul class="check-list"></ul>';
    const list = semantic.querySelector('ul');
    for (const check of result.semantic) {
      const item = document.createElement('li');
      item.className = check.ok ? 'ok' : 'bad';
      item.textContent = `${check.ok ? '✓' : '×'} ${check.rule}: ${check.detail}`;
      list.append(item);
    }
  } else {
    semantic.className = 'stage-content muted';
    semantic.textContent = 'Se revisa después de confirmar la estructura del ticket.';
  }
}

function analyzeTicket(text) {
  const result={valid:false,message:'',stage:'input',tokens:[],all_tokens:[],syntax:null,semantic:[],data:null};
  if(!text.trim()){result.message='Escribe un ticket o carga un archivo TXT.';return result;}
  const fields=[['ticket','TICKET','ID_TICKET',/^TK-[0-9]{3}$/],['usuario','USUARIO','USUARIO',/^[A-Za-z]+(_[A-Za-z]+)*$/],['area','AREA','AREA',/^(Administracion|Contabilidad|Recursos_Humanos|Ventas|Logistica)$/],['equipo','EQUIPO','ID_EQUIPO',/^EQ-[0-9]{3}$/],['tipo_de_equipo','TIPO_DE_EQUIPO','TIPO_EQUIPO',/^[A-Za-z0-9]+(_[A-Za-z0-9]+)*$/],['ubicacion','UBICACION','UBICACION',/^[A-Za-z0-9]+(_[A-Za-z0-9]+)*$/],['tipo_de_atencion','TIPO_DE_ATENCION','TIPO_ATENCION',/^(soporte|mantenimiento)$/],['detalle_del_problema','DETALLE_DEL_PROBLEMA','DETALLE_PROBLEMA',/^[a-z_]+$/],['prioridad','PRIORIDAD','PRIORIDAD',/^(baja|media|alta)$/],['fecha_de_apertura','FECHA_DE_APERTURA','FECHA',/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/]];
  const patterns={ID_TICKET:'TK-[0-9]{3}',USUARIO:'[A-Za-z]+(_[A-Za-z]+)*',AREA:'Administracion|Contabilidad|Recursos_Humanos|Ventas|Logistica',ID_EQUIPO:'EQ-[0-9]{3}',TIPO_EQUIPO:'[A-Za-z0-9]+(_[A-Za-z0-9]+)*',UBICACION:'[A-Za-z0-9]+(_[A-Za-z0-9]+)*',TIPO_ATENCION:'soporte|mantenimiento',DETALLE_PROBLEMA:'[a-z_]+',PRIORIDAD:'baja|media|alta',FECHA:'[0-9]{4}-[0-9]{2}-[0-9]{2}'};
  const keywords=['TICKET','USUARIO','AREA','EQUIPO','TIPO_DE_EQUIPO','UBICACION','TIPO_DE_ATENCION','DETALLE_DEL_PROBLEMA','PRIORIDAD','FECHA_DE_APERTURA'];
  let pos=0,line=1,col=1;const advance=s=>{for(const ch of s){if(ch==='\n'){line++;col=1;}else col++;}};
  const fail=(stage,message)=>{result.stage=stage;result.message=message;return result;};
  for(let i=0;i<fields.length;i++){
    const ws=text.slice(pos).match(/^\s*/)[0];advance(ws);pos+=ws.length;
    const [field,key,tokenName,pattern]=fields[i];
    const km=text.slice(pos).match(/^[A-Z_]+/);
    if(!km||km[0]!==key)return fail('syntactic',`Se esperaba el campo ${key} en línea ${line}, columna ${col}.`);
    const keywordStart={line,column:col};advance(km[0]);pos+=km[0].length;result.all_tokens.push({field:'palabra clave',token:key,lexeme:key,pattern:key,line:keywordStart.line,column:keywordStart.column});
    let w=text.slice(pos).match(/^\s*/)[0];advance(w);pos+=w.length;if(text[pos]!=='=')return fail('syntactic',`Se esperaba "=" después de ${key} en línea ${line}, columna ${col}.`);result.all_tokens.push({field:'separador',token:'=',lexeme:'=',pattern:'=',line,column:col});advance('=');pos++;
    w=text.slice(pos).match(/^\s*/)[0];advance(w);pos+=w.length;const vm=text.slice(pos).match(/^[^\s;=]+/);if(!vm)return fail('lexical',`Falta el valor de ${key} en línea ${line}, columna ${col}.`);
    const value=vm[0];if(!pattern.test(value))return fail('lexical',`Valor "${value}" no válido para ${key} en línea ${line}, columna ${col}.`);
    const valueStart={line,column:col};advance(value);pos+=value.length;result.tokens.push({field,token:tokenName,lexeme:value,pattern:patterns[tokenName],...valueStart});result.all_tokens.push({field,token:tokenName,lexeme:value,pattern:patterns[tokenName],...valueStart});
    if(i<fields.length-1){w=text.slice(pos).match(/^\s*/)[0];advance(w);pos+=w.length;if(text[pos]!==';')return fail('syntactic',`Se esperaba ";" después de ${key} en línea ${line}, columna ${col}.`);result.all_tokens.push({field:'separador',token:';',lexeme:';',pattern:';',line,column:col});advance(';');pos++;}
  }
  if(text.slice(pos).trim())return fail('syntactic','Hay contenido adicional después del ticket.');
  const values=result.tokens.map(t=>t.lexeme);const data=Object.fromEntries(fields.map(([field],i)=>[field,values[i]]));result.syntax={valid:true,rule:'start',fields:values.length};
  let dateOk=true;const dt=data.fecha_de_apertura;if(!/^\d{4}-\d{2}-\d{2}$/.test(dt)){dateOk=false;}else{const [y,m,d]=dt.split('-').map(Number);const parsed=new Date(Date.UTC(y,m-1,d));dateOk=parsed.getUTCFullYear()===y&&parsed.getUTCMonth()===m-1&&parsed.getUTCDate()===d;}
  result.semantic.push({rule:'Fecha existente',ok:dateOk,detail:dateOk?'Cumple':'La fecha de apertura no existe en el calendario.'});
  const priorityByArea={Administracion:'media',Contabilidad:'alta',Recursos_Humanos:'media',Ventas:'alta',Logistica:'baja'};const expected=priorityByArea[data.area];const priorityOk=data.prioridad===expected;
  result.semantic.push({rule:'Prioridad base del área',ok:priorityOk,detail:priorityOk?'Cumple':`Para el área ${data.area}, la prioridad base definida es ${expected}.`});
  const error=result.semantic.find(check=>!check.ok);if(error)return fail('semantic',error.detail);
  result.valid=true;result.stage='complete';result.message='Ticket válido: cumple la gramática y las reglas de negocio.';result.data=data;return result;
}
