from viveka.retrieval import retrieve, rag_answer

if __name__ == '__main__':
    q = 'What approval is required for discounts above 10 percent?'
    print('Evidence:', retrieve(q))
    print('Answer:', rag_answer(q))
