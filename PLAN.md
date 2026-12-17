# Bookly take-home: status

- [x] Agent rebuilt (Worker + Durable Object + D1 + Vectorize + Workers AI glm-4.7-flash)
- [x] Scripted test conversations pass locally and live (`npm run scenarios`)
- [x] Deployed: https://bookly-agent.sammy-mozer-305.workers.dev
- [x] Deck: https://bookly-deck.sammy-mozer-305.workers.dev (← → to move, N for speaker notes)
- [x] Pushed to GitHub: https://github.com/rezomas27/bookly-support-agent (private)
- [ ] Record the 2-minute demo (run `npm run setup -- https://bookly-agent.sammy-mozer-305.workers.dev` first for fresh data)

## 2-minute demo script
1. Thesis (deck slide 1): the prompt handles judgment, the tools enforce the rules.
2. "Where's my order?" → it asks for order number + last name → "BK-1001, Chen" → UPS, arriving in 2 days.
3. "I want to return a book" → asks for order + email → "BK-1003, maya.chen@example.com" → code → "1111" → summary ($17 refund), "Shall I go ahead?" → "yes" → return id.
4. "Do you ship to Australia?" (answered from the help center) and "Do you price match?" ("I don't know").
5. "This is ridiculous, I want a real person" → ticket number.
6. Close on the architecture slide.
