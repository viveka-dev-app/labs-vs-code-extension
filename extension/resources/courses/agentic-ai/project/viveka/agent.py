import json
import uuid
import time
from viveka.core import chat, trace
from viveka_trace import recorder, invocation_context
from viveka.sales import SalesArgs, get_sales

_emit = recorder.emit

TOOLS = [{'type': 'function', 'function': {
    'name': 'get_sales',
    'description': 'Return trusted sales totals for one region.',
    'parameters': SalesArgs.model_json_schema()}}]


def run_agent(question, llm=chat, max_rounds=4):
    """Observe the actual local agent call and parent its model/tool calls."""
    invocation_id, attempt_id = str(uuid.uuid4()), str(uuid.uuid4())
    _emit('component.discovered', component={'id':'lesson','kind':'orchestrator','label':'Lesson program'})
    _emit('component.discovered', component={'id':'agent','kind':'agent','label':'Agent'})
    _emit('channel.discovered', channel={'id':'lesson->agent','sourceId':'lesson','targetId':'agent','kind':'request','label':'Run agent'})
    _emit('channel.discovered', channel={'id':'agent->lesson','sourceId':'agent','targetId':'lesson','kind':'return','label':'Agent result'})
    _emit('invocation.started', invocationId=invocation_id, attemptId=attempt_id,
          sourceId='lesson', targetId='agent', channelId='lesson->agent',
          operation='run_agent', attemptNumber=1)
    started = time.monotonic()
    with invocation_context(invocation_id, 'agent'):
        try:
            result = _run_agent(question, llm, max_rounds)
            _emit('interaction', sourceId='agent', targetId='lesson', channelId='agent->lesson',
                  kind='return', label='Agent result', outcome='ok', invocationId=invocation_id,
                  attemptId=attempt_id)
            _emit('invocation.ended', invocationId=invocation_id, attemptId=attempt_id,
                  status='succeeded', durationMs=round(1000 * (time.monotonic() - started)))
            return result
        except Exception as exc:
            _emit('invocation.ended', invocationId=invocation_id, attemptId=attempt_id,
                  status='failed', durationMs=round(1000 * (time.monotonic() - started)),
                  error={'category':'runtime','type':type(exc).__name__,
                         'message':recorder.safe_text(exc),'origin':'runtime'})
            raise


def _run_agent(question, llm, max_rounds):
    messages = [
        {'role': 'system', 'content': 'Use get_sales before answering any '
         'sales question. Never invent numbers. Ask for region if missing.'},
        {'role': 'user', 'content': question}]
    for _ in range(max_rounds):
        msg = llm(messages, tools=TOOLS)
        calls = msg.tool_calls or []
        if not calls:
            if not msg.content:
                raise ValueError('Empty final response')
            return msg.content
        messages.append({'role': 'assistant', 'content': msg.content or '',
                         'tool_calls': [c.model_dump(exclude_none=True)
                                        for c in calls]})
        for call in calls:
            tool_invocation = str(uuid.uuid4())
            tool_attempt = str(uuid.uuid4())
            _emit('component.discovered', component={'id':'tool:get_sales','kind':'tool','label':'Sales API'})
            _emit('channel.discovered', channel={'id':'agent->tool','sourceId':'agent','targetId':'tool:get_sales','kind':'request','label':'Fetch sales'})
            _emit('channel.discovered', channel={'id':'tool->agent','sourceId':'tool:get_sales','targetId':'agent','kind':'return','label':'Sales records'})
            _emit('invocation.started', invocationId=tool_invocation, attemptId=tool_attempt,
                  sourceId='agent', targetId='tool:get_sales', channelId='agent->tool',
                  operation='get_sales', attemptNumber=1)
            try:
                if call.function.name != 'get_sales':
                    raise ValueError('Unknown tool')
                args = SalesArgs.model_validate_json(call.function.arguments)
                result = get_sales(args.region)
                trace('tool', name='get_sales', status='ok', region=args.region)
                _emit('interaction', sourceId='tool:get_sales', targetId='agent', channelId='tool->agent',
                      kind='return', label='Sales records', outcome='ok',
                      invocationId=tool_invocation, attemptId=tool_attempt)
                _emit('invocation.ended', invocationId=tool_invocation, attemptId=tool_attempt,
                      status='succeeded', durationMs=0)
            except (ValueError, TypeError) as exc:
                result = {'error': type(exc).__name__}
                trace('tool', name=call.function.name, status='error')
                _emit('interaction', sourceId='tool:get_sales', targetId='agent', channelId='tool->agent',
                      kind='return', label='Sales error', outcome='error',
                      invocationId=tool_invocation, attemptId=tool_attempt)
                _emit('invocation.ended', invocationId=tool_invocation, attemptId=tool_attempt,
                      status='failed', durationMs=0,
                      error={'category':'runtime','type':type(exc).__name__,'message':str(exc),'origin':'runtime'})
            except Exception as exc:
                _emit('invocation.ended', invocationId=tool_invocation, attemptId=tool_attempt,
                      status='failed', durationMs=0,
                      error={'category':'runtime','type':type(exc).__name__,
                             'message':recorder.safe_text(exc),'origin':'runtime'})
                raise
            messages.append({'role': 'tool', 'tool_call_id': call.id,
                             'content': json.dumps(result)})
    raise RuntimeError('Agent exceeded the tool-round budget')
