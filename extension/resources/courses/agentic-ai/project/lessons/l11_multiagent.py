from viveka.workflow import build_graph, start_review

if __name__ == '__main__':
    graph = build_graph()
    _, state = start_review(graph, 'Review Bengaluru sales')
    print('Facts:', state.get('facts'))
    print('Draft:', state.get('draft'))
    print('Verified:', state.get('verified'))
    print('Pending approval:', state.get('__interrupt__'))
    # Deliberately do not resume or publish in this lesson.
