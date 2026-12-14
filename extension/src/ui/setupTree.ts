import * as vscode from 'vscode';

type Node = { kind: 'group'; id: 'environment'|'provider' } | { kind: 'action'; id: string; label: string; command: string; description?: string };
export interface SetupState { python?: string; environment: string; provider: string; model?: string; connection: string }
export class SetupTree implements vscode.TreeDataProvider<Node> {
  private readonly changed = new vscode.EventEmitter<Node|undefined>();
  readonly onDidChangeTreeData = this.changed.event;
  constructor(private readonly state: () => SetupState) {}
  refresh(): void { this.changed.fire(undefined); }
  getChildren(element?: Node): Node[] {
    if (!element) return [{kind:'group',id:'environment'},{kind:'group',id:'provider'}];
    if(element.kind==='action')return [];
    const s=this.state();
    return element.id==='environment' ? [
      {kind:'action',id:'python',label:'Python interpreter',description:s.python??'Not selected',command:'viveka.selectPython'},
      {kind:'action',id:'prepare',label:'Prepare environment',description:s.environment,command:'viveka.prepareEnvironment'},
      {kind:'action',id:'check',label:'Check environment',command:'viveka.diagnostics'}
    ] : [
      {kind:'action',id:'select-provider',label:'Provider',description:s.provider,command:'viveka.selectProvider'},
      {kind:'action',id:'key',label:'OpenRouter key',description:'Set or forget securely',command:'viveka.configureApiKey'},
      {kind:'action',id:'model',label:'Model',description:s.model??'Not selected',command:'viveka.selectModel'},
      {kind:'action',id:'connection',label:'Test connection',description:s.connection,command:'viveka.testProvider'},
      {kind:'action',id:'embedding',label:'Optional local embeddings',command:'viveka.configureEmbeddingProvider'}
    ];
  }
  getTreeItem(node: Node): vscode.TreeItem {
    if(node.kind==='group') {
      const item=new vscode.TreeItem(node.id==='environment'?'Python environment':'LLM provider',vscode.TreeItemCollapsibleState.Expanded);
      item.id=`viveka.setup.${node.id}`;item.contextValue='viveka.setup.group';return item;
    }
    const item=new vscode.TreeItem(node.label,vscode.TreeItemCollapsibleState.None);
    item.id=`viveka.setup.${node.id}`;item.description=node.description;item.command={command:node.command,title:node.label};item.contextValue='viveka.setup.action';
    return item;
  }
}
