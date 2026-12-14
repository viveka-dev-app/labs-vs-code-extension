import argparse
from viveka.workflow import build_graph, start_review, finish_review

if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--region', default='Bengaluru',
                   choices=['Bengaluru','Mumbai','Chennai'])
    p.add_argument('--mcp', action='store_true')
    args = p.parse_args()
    graph = build_graph(use_mcp=args.mcp)
    config, state = start_review(graph, f'Review {args.region} sales')
    if not state.get('__interrupt__'):
        raise SystemExit('Verification failed; no report published.')
    print('Facts:', state['facts'])
    print('Retrieved policies:', state['policies'])
    print('Draft:', state['draft'])
    approved = input('Approve report? Type YES: ') == 'YES'
    result = finish_review(graph, config, approved)
    print('Report:', result.get('report_path','Not published'))
