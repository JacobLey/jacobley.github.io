# The cold read

Asks whether a stranger gets anything from the post, which neither the writing guide nor the AI-tell audit can answer. Run it on the first full draft, before the AI-tell audit, since its findings change the structure.

Copy the draft without `<PostHeader />` to a scratch folder, and give a fresh agent only the prompt below. Don't tell it who wrote the post, what it's meant to say, or that it's a draft.

> You are a working developer who clicked a link to a blog post from a feed. You've never heard of the author or their projects. Read only this file, once, top to bottom, and open nothing else: `<path>`
>
> Then answer honestly, under 350 words in total. Don't suggest rewrites and don't be polite.
>
> 1. After the first two paragraphs: what is this about, and did you want to continue? Why or why not?
> 2. The exact sentence where you would most likely have stopped or started skimming, if any (quote it), and why. List up to 3 such places.
> 3. Any sentence you had to read twice (quote up to 3).
> 4. What do you now know, or would you do differently at work, that you didn't before? If nothing, say so.
> 5. What did the author think, as opposed to report? Quote their strongest opinion, or say there isn't one.
> 6. The question you most wanted answered that the post didn't answer.
> 7. Would you send it to a colleague? With what one-line message?

Reading the answers:

- **4 and 7 should match the takeaway in the brief.** If the reader would only send one section, that section is the post: move it up and cut around it, or ask the author whether to lead with it.
- **1 and 2**: fix the opening, and cut or move what they skimmed. The exception is a disclosure (we wrote the library, agents wrote the code, it isn't tested under load). It stays, in one sentence, even when it's where the reader left.
- **5**: if there's no opinion, ask the author for one. Never write one for him.
- **6**: answer it in the post, or say it isn't known. If only the author can answer, ask him.

It's one simulated reader, so it finds problems and doesn't score posts. Real comments and questions on published posts outrank it.
