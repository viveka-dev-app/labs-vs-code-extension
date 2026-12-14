from viveka.core import chat

if __name__ == '__main__':
    messages = [{'role':'system','content':'Answer in one short sentence.'},
                {'role':'user','content':'Explain a sales target.'}]
    msg = chat(messages)
    print(msg.content)
