import json
import uuid
from viveka.core import chat, trace, _emit
from viveka.sales import SalesArgs, get_sales

TOOLS = [{'type': 'function', 'function': {
    'name': 'get_sales',
    'description': 'Return trusted sales totals for one region.',
    'parameters': SalesArgs.model_json_schema()}}]


def run_agent(question, llm=chat, max_rounds=4):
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
                      kind='return', label='Sales records', outcome='ok')
                _emit('invocation.ended', invocationId=tool_invocation, attemptId=tool_attempt,
                      status='succeeded', durationMs=0)
            except (ValueError, TypeError) as exc:
                result = {'error': type(exc).__name__}
                trace('tool', name=call.function.name, status='error')
                _emit('interaction', sourceId='tool:get_sales', targetId='agent', channelId='tool->agent',
                      kind='return', label='Sales error', outcome='error')
                _emit('invocation.ended', invocationId=tool_invocation, attemptId=tool_attempt,
                      status='failed', durationMs=0,
                      error={'category':'runtime','type':type(exc).__name__,'message':str(exc),'origin':'runtime'})
            messages.append({'role': 'tool', 'tool_call_id': call.id,
                             'content': json.dumps(result)})
    raise RuntimeError('Agent exceeded the tool-round budget')
