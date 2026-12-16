import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
const escape = (value: string): string => value.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c] ?? c));

export interface SetupState { python?: string; pythonVersion?: string; environment: string; provider: string; model?: string; connection: string; projectReady: boolean; trusted: boolean; models?: { id: string; label: string }[]; modelsLoading?: boolean; modelsError?: string; pythonChoices?: {executable:string;version:string}[]; embeddingChoices?: string[]; embeddingModel?: string }
export function setupCount(s: SetupState): number { return Number(!!s.python)+Number(s.environment==='Ready')+Number(s.provider!=='Not selected')+Number(!!s.model)+Number(s.connection==='Connected'); }
const actions = new Set(['guidedSetup','prepareEnvironment','diagnostics','testProvider','viewExecutionLogs','selectProviderInline','loadModelsInline','selectModelInline','saveKeyInline','forgetKeyInline','discoverPythonInline','selectPythonInline','browsePythonInline','loadEmbeddingsInline','selectEmbeddingInline']);
const stateKind = (value: string): 'ready'|'running'|'failed'|'pending' => {
  if(['Ready','Prepared','Connected'].includes(value))return 'ready';
  if(/ing\b|Discovering/.test(value))return 'running';
  if(/Needs attention|Failed|Timed out/.test(value))return 'failed';
  return 'pending';
};
const badge = (value: string, kind: ReturnType<typeof stateKind>): string => `<span class="badge ${kind}">${escape(value)}</span>`;
const row = (icon: string, label: string, value: string, kind: ReturnType<typeof stateKind>, action?: string): string => `<div class="row"><span class="state-icon ${kind}" aria-hidden="true">${icon}</span><span class="row-label">${escape(label)}</span>${action?`<button class="text-action" data-action="${action}">${escape(value)}</button>`:badge(value,kind)}</div>`;
const button = (action: string, label: string, primary = false, disabled = false): string => `<button data-action="${action}" class="${primary?'primary':'secondary'}"${disabled?' disabled':''}>${escape(label)}</button>`;

export const setupCss = `
  .setup-section{line-height:1.4}
  .setup-section .progress-row{display:flex;align-items:center;gap:8px;margin:0 12px 10px}
  .setup-section .track{height:4px;border-radius:4px;flex:1;min-width:30px;background:var(--viveka-chip);overflow:hidden}
  .setup-section .fill{height:100%;border-radius:4px;background:linear-gradient(90deg,var(--viveka-accent-1),var(--viveka-accent-2))}
  .setup-section .fill.p0{width:0}.setup-section .fill.p1{width:20%}.setup-section .fill.p2{width:40%}.setup-section .fill.p3{width:60%}.setup-section .fill.p4{width:80%}.setup-section .fill.p5{width:100%}
  .setup-section .progress-label{white-space:nowrap;color:var(--vscode-descriptionForeground,#8b8b96);font-size:11px}
  .setup-section .card{margin:0 8px 8px;border-radius:14px;background:linear-gradient(165deg,var(--viveka-card-2) 0%,var(--viveka-card) 46%);border:1px solid var(--vscode-panel-border,#2a2a31);box-shadow:var(--viveka-shadow);padding:13px 12px 11px;position:relative;overflow:hidden}
  .setup-section .card::before{content:"";position:absolute;inset:0 0 auto 0;height:2px;background:linear-gradient(90deg,var(--viveka-accent-1),var(--viveka-accent-2));opacity:.55}
  .setup-section h3{margin:0 0 8px;font-size:11px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:var(--vscode-descriptionForeground,#8b8b96)}
  .setup-section .row{display:flex;align-items:center;gap:7px;min-height:28px;flex-wrap:wrap}
  .setup-section .state-icon{width:16px;flex:none;text-align:center;font-weight:700}
  .setup-section .state-icon.ready{color:var(--viveka-green)}
  .setup-section .state-icon.failed{color:var(--vscode-errorForeground,#f14c4c)}
  .setup-section .state-icon.running{color:var(--viveka-amber)}
  .setup-section .state-icon.pending{color:var(--vscode-descriptionForeground,#8b8b96)}
  .setup-section .row-label{flex:1;min-width:90px}
  .setup-section .badge{padding:2px 7px;border-radius:999px;font-size:10px;font-weight:650;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:var(--viveka-chip);color:var(--vscode-descriptionForeground,#8b8b96)}
  .setup-section .badge.ready{color:var(--viveka-green)}
  .setup-section .badge.failed{color:var(--vscode-errorForeground,#f14c4c)}
  .setup-section .badge.running{color:var(--viveka-amber)}
  .setup-section .actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
  .setup-section button{font:inherit;font-size:12px;cursor:pointer;border-radius:8px;padding:5px 9px;border:1px solid var(--vscode-button-border,transparent);transition:background .15s}
  .setup-section button.primary{background:var(--vscode-button-background);color:var(--vscode-button-foreground)}
  .setup-section button.primary:hover{background:var(--vscode-button-hoverBackground)}
  .setup-section button.secondary{background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground)}
  .setup-section button.secondary:hover{background:var(--vscode-button-secondaryHoverBackground)}
  .setup-section button.text-action{border:0;background:transparent;color:var(--vscode-textLink-foreground,#7c9cff);padding:2px 0;text-align:left;max-width:100%;overflow-wrap:anywhere}
  .setup-section button:focus-visible,.setup-section summary:focus-visible,.setup-section select:focus-visible,.setup-section input:focus-visible{outline:2px solid var(--vscode-focusBorder);outline-offset:2px}
  .setup-section button:disabled{opacity:.55;cursor:not-allowed}
  .setup-section .field-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:8px}
  .setup-section .field-label{display:block;color:var(--vscode-descriptionForeground,#8b8b96);margin:6px 0 4px;font-size:11px}
  .setup-section .field-help{color:var(--vscode-errorForeground,#f14c4c);font-size:.9em;margin:6px 0 0;overflow-wrap:anywhere}
  .setup-section .minor{color:var(--vscode-descriptionForeground,#8b8b96);font-size:.9em;margin:4px 0 6px}
  .setup-section .muted{color:var(--vscode-descriptionForeground,#8b8b96);margin:0 12px 10px}
  .setup-section details{border:1px solid var(--vscode-panel-border,#2a2a31);border-radius:10px;padding:8px 10px;margin:8px 0 0;background:var(--vscode-sideBar-background,transparent)}
  .setup-section details summary{cursor:pointer;font-size:12px;font-weight:600;color:var(--vscode-descriptionForeground,#8b8b96)}
  .setup-section select,.setup-section input{width:100%;min-height:32px;padding:4px 6px;border-radius:8px;border:1px solid var(--vscode-dropdown-border,#3c3c44);background:var(--vscode-dropdown-background,#1f1f27);color:var(--vscode-dropdown-foreground,#d4d4d8);font:inherit;font-size:12px}
`;

export function renderSetupSectionHtml(state: SetupState): string {
  const count=setupCount(state), envKind=stateKind(state.environment), connectionKind=stateKind(state.connection);
  const pythonLabel=state.python?([state.pythonVersion?'Python '+state.pythonVersion+' - ':'',state.python].join('')):'Choose interpreter';
  const canExecute=state.projectReady&&state.trusted;
  return `<div class="setup-section">
  <div class="progress-row"><div class="track" role="progressbar" aria-label="Setup progress" aria-valuemin="0" aria-valuemax="5" aria-valuenow="${count}"><div class="fill p${count}"></div></div><span class="progress-label">${count} of 5 ready</span></div>
  ${!state.projectReady?'<p class="muted">Create or open a Viveka project to prepare its environment.</p>':''}
  <section class="card" aria-label="Python environment"><h3>Python Environment</h3>
  ${row(state.python?'&#10003;':'&#9675;','Python interpreter',pythonLabel,state.python?'ready':'pending')}
  <label class="field-label" for="python">Available Python</label><select id="python" data-select="selectPythonInline"${!canExecute?' disabled':''}><option value="">${state.pythonChoices?.length?'Choose interpreter':state.environment==='Discovering Python'?'Detecting Python...':'No compatible Python detected'}</option>${(state.pythonChoices??[]).map(item=>`<option value="${escape(item.executable)}"${state.python===item.executable?' selected':''}>Python ${escape(item.version)} - ${escape(item.executable)}</option>`).join('')}</select><div class="actions">${button('discoverPythonInline','Refresh Python',false,!canExecute)}${button('browsePythonInline','Browse for Python',false,!canExecute)}</div>
  ${row(envKind==='ready'?'&#10003;':envKind==='failed'?'!':envKind==='running'?'&#8635;':'&#9675;','Prepare environment',state.environment,envKind)}
  ${row(envKind==='ready'?'&#10003;':'i','Check environment',envKind==='ready'?'Passed':'Run diagnostics',envKind==='ready'?'ready':'pending','diagnostics')}
  <div class="actions">${button('prepareEnvironment','Prepare environment',true,!canExecute||envKind==='running')}${button('diagnostics','Run diagnostics',false,!canExecute||envKind==='running')}</div></section>
  <section class="card" aria-label="LLM provider"><h3>LLM Provider</h3><div class="field-grid"><div><label class="field-label" for="provider">Provider</label><select id="provider" data-select="selectProviderInline"><option value="">Choose provider</option><option value="ollama"${state.provider==='ollama'?' selected':''}>Ollama (local)</option><option value="openrouter"${state.provider==='openrouter'?' selected':''}>OpenRouter (personal key)</option></select></div><div><label class="field-label" for="model">Model</label><select id="model" data-select="selectModelInline"${state.provider==='Not selected'||state.modelsLoading?' disabled':''}><option value="">${state.modelsLoading?'Loading models...':state.models?.length?'Choose model':'No models loaded'}</option>${(state.models??[]).map(item=>`<option value="${escape(item.id)}"${state.model===item.id?' selected':''}>${escape(item.label)}</option>`).join('')}</select></div></div><div class="actions">${button('loadModelsInline',state.modelsLoading?'Loading models...':'Refresh models',false,state.provider==='Not selected'||!!state.modelsLoading)}</div>${state.modelsError?`<p class="field-help" role="alert">${escape(state.modelsError)}</p>`:''}
  <div class="row"><span class="state-icon ${connectionKind}" aria-hidden="true">${connectionKind==='ready'?'&#10003;':connectionKind==='failed'?'!':connectionKind==='running'?'&#8635;':'i'}</span><span>Connection: ${escape(state.connection)}</span></div>
  <div class="actions">${button('testProvider','Test connection',false,!canExecute||!state.model||connectionKind==='running')}</div><details class="inline-details"><summary>Manage OpenRouter key</summary><p class="minor">Stored only in VS Code SecretStorage. The key is never shown here after saving.</p><label class="field-label" for="openrouter-key">Personal key</label><input id="openrouter-key" type="password" autocomplete="off" placeholder="Enter or replace key"><div class="actions">${button('saveKeyInline','Save key',false)}${button('forgetKeyInline','Forget key',false)}</div></details></section>
  <details class="embedding-details"><summary>Optional local embeddings</summary><p class="minor">Configure a local Ollama embedding model only for lessons that use it.</p><label class="field-label" for="embedding">Embedding model</label><select id="embedding" data-select="selectEmbeddingInline"${!canExecute?' disabled':''}><option value="">${state.embeddingModel?escape(state.embeddingModel):'Choose local model'}</option>${(state.embeddingChoices??[]).map(id=>`<option value="${escape(id)}"${state.embeddingModel===id?' selected':''}>${escape(id)}</option>`).join('')}</select><div class="actions">${button('loadEmbeddingsInline','Load local models',false,!canExecute)}</div></details>
  <div class="footer actions">${button('guidedSetup','Guided setup',false,!canExecute)}${button('viewExecutionLogs','View live output',false)}</div>
  </div>`;
}

export function renderSetupHtml(state: SetupState, nonce: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';"><title>Viveka setup</title><style nonce="${nonce}">
  *{box-sizing:border-box}body{font-family:var(--vscode-font-family);font-size:var(--vscode-font-size);color:var(--vscode-foreground);background:var(--vscode-sideBar-background);margin:0;padding:8px 0 12px;--viveka-accent-1:#7c5cff;--viveka-accent-2:#22d3ee;--viveka-amber:#f5a524;--viveka-green:#34d399;--viveka-card:#1d1d24;--viveka-card-2:#1f2030;--viveka-chip:rgba(255,255,255,.07);--viveka-shadow:0 10px 26px rgba(0,0,0,.35)}
  body.vscode-light{--viveka-accent-1:#6d4aff;--viveka-accent-2:#0ea5b7;--viveka-amber:#d97706;--viveka-green:#059669;--viveka-card:#ffffff;--viveka-card-2:#f3f2ff;--viveka-chip:rgba(15,15,30,.06);--viveka-shadow:0 10px 26px rgba(40,40,90,.12)}
  ${setupCss}
  </style></head><body>${renderSetupSectionHtml(state)}<script nonce="${nonce}">const api=acquireVsCodeApi();document.addEventListener('click',event=>{const target=event.target;if(!(target instanceof Element))return;const button=target.closest('button[data-action]');if(button&&!button.disabled){const value=button.dataset.action==='saveKeyInline'?document.querySelector('#openrouter-key').value:undefined;api.postMessage({type:'action',action:button.dataset.action,value})}});document.addEventListener('change',event=>{const target=event.target;if(target instanceof HTMLSelectElement&&target.dataset.select)api.postMessage({type:'action',action:target.dataset.select,value:target.value})});</script></body></html>`;
}

export class SetupPanel implements vscode.WebviewViewProvider {
  static readonly viewId = 'viveka.setup';
  private view?: vscode.WebviewView;
  private modelProvider?: string;
  private models: {id:string;label:string}[]=[];
  private modelsLoading=false;
  private modelsError?: string;
  private pythonChoices: {executable:string;version:string}[]=[];
  private embeddingChoices: string[]=[];
  constructor(private readonly state: () => SetupState, private readonly onAction: (action: string, value?: string) => Promise<void>, private readonly onVisible: (() => Promise<void>) | undefined = undefined) {}
  handleMessage(message: unknown): void {
    if(!message||typeof message!=='object')return;
    const value=message as Record<string,unknown>;
    if(value.type==='action'&&typeof value.action==='string'&&actions.has(value.action)&&(value.value===undefined||typeof value.value==='string'))void this.onAction(value.action,value.value as string|undefined).catch(error=>void vscode.window.showErrorMessage(String(error)));
  }
  notifyVisible(): void { void this.onVisible?.(); }
  snapshot(): SetupState {
    const s=this.state();
    return {...s,models:this.modelProvider===s.provider?this.models:[],modelsLoading:this.modelProvider===s.provider&&this.modelsLoading,modelsError:this.modelProvider===s.provider?this.modelsError:undefined,pythonChoices:this.pythonChoices,embeddingChoices:this.embeddingChoices};
  }
  sectionHtml(): string { return renderSetupSectionHtml(this.snapshot()); }
  setModels(provider: string, models: {id:string;label:string}[]): void {this.modelProvider=provider;this.models=models;this.modelsLoading=false;this.modelsError=undefined;this.refresh();}
  setModelsLoading(provider: string): void {this.modelProvider=provider;this.models=[];this.modelsLoading=true;this.modelsError=undefined;this.refresh();}
  setModelsError(provider: string, message: string): void {this.modelProvider=provider;this.models=[];this.modelsLoading=false;this.modelsError=message;this.refresh();}
  clearModels(): void {this.modelProvider=undefined;this.models=[];this.modelsLoading=false;this.modelsError=undefined;this.refresh();}
  availableModel(provider: string, id: string): boolean {return this.modelProvider===provider&&this.models.some(model=>model.id===id);}
  setPythonChoices(choices: {executable:string;version:string}[]): void {this.pythonChoices=choices;this.refresh();}
  availablePython(executable: string): {executable:string;version:string}|undefined {return this.pythonChoices.find(item=>item.executable===executable);}
  setEmbeddingChoices(choices: string[]): void {this.embeddingChoices=choices;this.refresh();}
  availableEmbedding(id: string): boolean {return this.embeddingChoices.includes(id);}
  refresh(): void {
    if (!this.view) return;
    this.view.webview.html = renderSetupHtml(this.snapshot(), randomBytes(16).toString('hex'));
  }
  resolveWebviewView(view: vscode.WebviewView): void {
    this.view=view;view.webview.options={enableScripts:true,localResourceRoots:[]};
    view.onDidDispose(()=>{if(this.view===view)this.view=undefined;});
    view.webview.onDidReceiveMessage((message: unknown)=>{this.handleMessage(message);});
    this.refresh();
    view.onDidChangeVisibility(()=>{if(view.visible)void this.notifyVisible?.();});
    if(view.visible)void this.notifyVisible?.();
  }
}
