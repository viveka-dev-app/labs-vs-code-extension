import { Channel, Component, RunInfo, TraceEvent } from '../trace/types';
import { UsageSummary } from '../usage/usage';

export interface PreviewTrace { label: string; run: RunInfo; events: TraceEvent[]; usageSummary: UsageSummary }

const at = 1797500000000;
const actor = (id: string, kind: Component['kind'], label: string): Component => ({ id, kind, label });
const link = (sourceId: string, targetId: string, kind: Channel['kind']): Channel => ({ id: `${sourceId}-${targetId}-${kind}`, sourceId, targetId, kind });

function makePreview(label: string, components: Component[], channels: Channel[], steps: Array<[string,string,Channel['kind'],string]>, status: RunInfo['status'] = 'succeeded', errorAt = -1): PreviewTrace {
  const runId = `preview-${label.toLowerCase().replace(/[^a-z0-9]+/g,'-')}`;
  const run: RunInfo = { runId, lessonKey: 'synthetic-preview', startedAt: at, endedAt: at + steps.length * 100, status, traceQuality: 'full', topology: { components, channels }, schemaVersion: 1 };
  const events: TraceEvent[] = [{ schemaVersion: 1, eventId: 'run-start', runId, producerId: 'preview', producerSequence: 1, timestampMs: at, type: 'run.started', lessonKey: run.lessonKey }];
  let seq = 1;
  for (const [sourceId,targetId,kind,text] of steps) {
    seq++;
    const channel = channels.find(c=>c.sourceId===sourceId && c.targetId===targetId && c.kind===kind);
    if (!channel) throw new Error(`Missing preview channel ${sourceId} → ${targetId}`);
    const invocationId = `call-${Math.ceil((seq-2)/2)}`;
    if (kind === 'request') events.push({ schemaVersion: 1, eventId: `start-${seq}`, runId, producerId: 'preview', producerSequence: seq * 2 - 1, timestampMs: at + seq * 100 - 1, type: 'invocation.started', invocationId, attemptId: invocationId, sourceId, targetId, channelId: channel.id, operation: text, attemptNumber: 1 });
    events.push({ schemaVersion: 1, eventId: `interaction-${seq}`, runId, producerId: 'preview', producerSequence: seq * 2, timestampMs: at + seq * 100, type: 'interaction', invocationId, attemptId: invocationId, sourceId, targetId, channelId: channel.id, kind, label: text, outcome: seq-2===errorAt?'error':'ok' });
    if (seq-2===errorAt) events.push({ schemaVersion: 1, eventId: 'failure', runId, producerId: 'preview', producerSequence: seq * 2 + 1, timestampMs: at + seq * 100 + 1, type: 'invocation.ended', invocationId, attemptId: invocationId, status: 'failed', error: { category: 'authentication', type: 'HTTPError', message: 'HTTP 401 Unauthorized', httpStatus: 401, origin: 'provider' } });
  }
  if (status !== 'running' && status !== 'starting') events.push({ schemaVersion: 1, eventId: 'run-end', runId, producerId: 'preview', producerSequence: 999, timestampMs: at + steps.length * 100 + 10, type: 'run.ended', status });
  const modelCalls = steps.filter(s=>s[2]==='request' && (s[1]==='llm'||s[1]==='shared')).length;
  const usageSummary: UsageSummary = { registryVersion:'synthetic-preview', pricingAsOf:'2026-12-16', currency:'USD', attemptsWithUsage:modelCalls, totalAttempts:modelCalls, logicalCalls:modelCalls, coverage:`${modelCalls}/${modelCalls} attempts reported usage`, inputTokens:modelCalls*1200, outputTokens:modelCalls*300, reasoningTokens:modelCalls*100, cachedReadTokens:0, cacheWriteTokens:0, totalTokens:modelCalls*1500, missingFieldCounts:{inputTokens:0,outputTokens:0,reasoningTokens:0,cachedReadTokens:0,cacheWriteTokens:0,totalTokens:0}, byModel:modelCalls?{'preview/model':{provider:'preview',model:'model',attempts:modelCalls,pricedAttempts:0,unpricedAttempts:modelCalls,inputTokens:modelCalls*1200,outputTokens:modelCalls*300,reasoningTokens:modelCalls*100,cachedReadTokens:0,cacheWriteTokens:0,totalTokens:modelCalls*1500,missingInputAttempts:0,missingOutputAttempts:0,missingReasoningAttempts:0,knownCostUsd:null,costStatus:'unavailable'}}:{}, attempts:[], pricedAttempts:0, unpricedAttempts:modelCalls, unattributedAttempts:0, costStatus:modelCalls?'unavailable':'none', totalCostUsd:null, knownCostUsd:null, costProvenance:'Synthetic preview fixture; not a provider rate or invoice.', dataQuality:[] };
  return { label, run, events, usageSummary };
}

const user=actor('user','user','User'), agent=actor('agent','agent','Agent Orchestrator'), llm=actor('llm','llm','LLM'), tool=actor('tool','tool','Sales API');
const simpleChannels=[link('user','agent','request'),link('agent','user','return'),link('agent','llm','request'),link('llm','agent','return'),link('agent','tool','request'),link('tool','agent','return')];
const simpleSteps: Array<[string,string,Channel['kind'],string]> = [
  ['user','agent','request','Submit user request'],['agent','llm','request','Select tool'],['llm','agent','return','Return tool selection'],['agent','tool','request','Fetch monthly sales'],['tool','agent','return','Return sales records'],['agent','llm','request','Generate answer using sales data'],['llm','agent','return','Return generated answer'],['agent','user','return','Deliver final response']
];
const supervisor=actor('supervisor','orchestrator','Supervisor'), sales=actor('sales','agent','Sales Agent'), inventory=actor('inventory','agent','Inventory Agent'), shared=actor('shared','llm','Shared LLM'), salesApi=actor('salesApi','api','Sales API'), inventoryApi=actor('inventoryApi','api','Inventory API');
const multiChannels=[link('user','supervisor','request'),link('supervisor','user','return'),link('supervisor','sales','request'),link('sales','supervisor','return'),link('supervisor','inventory','request'),link('inventory','supervisor','return'),link('sales','shared','request'),link('shared','sales','return'),link('inventory','shared','request'),link('shared','inventory','return'),link('sales','salesApi','request'),link('salesApi','sales','return'),link('inventory','inventoryApi','request'),link('inventoryApi','inventory','return')];
const multiSteps: Array<[string,string,Channel['kind'],string]> = [
  ['user','supervisor','request','Request recommendations'],['supervisor','sales','request','Delegate sales'],['supervisor','inventory','request','Delegate inventory'],['sales','shared','request','Select sales tool'],['inventory','shared','request','Select inventory tool'],['shared','sales','return','Return sales selection'],['sales','salesApi','request','Fetch sales'],['shared','inventory','return','Return inventory selection'],['inventory','inventoryApi','request','Fetch stock'],['salesApi','sales','return','Return sales records'],['sales','shared','request','Analyse sales'],['inventoryApi','inventory','return','Return stock records'],['inventory','shared','request','Identify shortages'],['shared','sales','return','Return sales analysis'],['sales','supervisor','return','Submit sales report'],['shared','inventory','return','Return shortage analysis'],['inventory','supervisor','return','Submit inventory report'],['supervisor','user','return','Deliver recommendations']
];

export const previewTraces: Record<string, PreviewTrace> = {
  replay: makePreview('Flow replay', [user,agent,llm,tool], simpleChannels, simpleSteps),
  completed: makePreview('Flow completed', [user,agent,llm,tool], simpleChannels, simpleSteps),
  error: makePreview('Tool error', [user,agent,llm,tool], simpleChannels, simpleSteps.slice(0,4), 'failed', 3),
  multi: makePreview('Multi agent', [user,supervisor,sales,inventory,shared,salesApi,inventoryApi], multiChannels, multiSteps),
  capstone: makePreview('Capstone usage', [user,agent,llm,tool], simpleChannels, simpleSteps),
};

previewTraces.capstone.usageSummary = {
  registryVersion: 'synthetic-preview', pricingAsOf: '2026-12-16', currency: 'USD',
  attemptsWithUsage: 2, totalAttempts: 2, logicalCalls: 2, coverage: '2/2 attempts reported usage',
  inputTokens: 2000, outputTokens: 500, reasoningTokens: 300, cachedReadTokens: 0, cacheWriteTokens: 0, totalTokens: 2500,
  missingFieldCounts: { inputTokens: 0, outputTokens: 0, reasoningTokens: 0, cachedReadTokens: 0, cacheWriteTokens: 0, totalTokens: 0 },
  byModel: { 'preview/model': { provider: 'preview', model: 'model', attempts: 2, pricedAttempts: 2, unpricedAttempts: 0, inputTokens: 2000, outputTokens: 500, reasoningTokens: 300, cachedReadTokens: 0, cacheWriteTokens: 0, totalTokens: 2500, missingInputAttempts: 0, missingOutputAttempts: 0, missingReasoningAttempts: 0, knownCostUsd: 0.009, costStatus: 'complete' } },
  attempts: [], pricedAttempts: 2, unpricedAttempts: 0, unattributedAttempts: 0, costStatus: 'complete', totalCostUsd: 0.009, knownCostUsd: 0.009,
  costProvenance: 'Synthetic preview fixture; not a provider rate or invoice.', dataQuality: [],
};
