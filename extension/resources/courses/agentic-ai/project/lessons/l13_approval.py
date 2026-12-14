from viveka.workflow import build_graph, start_review, finish_review

if __name__ == '__main__':
    graph = build_graph()
    config, state = start_review(graph, 'Review Bengaluru sales')
    if not state.get('__interrupt__'):
        print('Review failed; nothing published.')
    else:
        print('Review facts:', state['facts'])
        print('Review draft:', state['draft'])
        approved = input('Approve report? Type YES: ') == 'YES'
        state = finish_review(graph, config, approved)
        print('Report:', state.get('report_path', 'Not published'))
