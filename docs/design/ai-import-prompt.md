# The prompt for a bracket

What UV gives another AI with a bracket from other software (14 Dec; `ai-import.md` §3, "A Challonge bracket"). The link's format is in the prompt itself. Nothing opens such a link yet.

```
Please turn the attached tournament bracket into one link like these.

A finished 5-player event, race to 4:
https://thediveclub.org/t#name=Friday+Knockout&format=single&race=4&players=1.Ann+Botha,2.Ben,3.Cy,4.Di,5.Eve&M1=4-5:4-1&M2=1-4:2-4&M3=2-3:3-4&M4=4-3:4-0

The same event before its last two matches were played:
https://thediveclub.org/t#name=Friday+Knockout&format=single&race=4&players=1.Ann+Botha,2.Ben,3.Cy,4.Di,5.Eve&M1=4-5:4-1&M2=1-4:2-4&M3=2-3&M4=4-W3

How to read them:
- name is the event's name as printed. format is single, double or roundrobin. race is the number of frames that wins a match.
- players is everybody in the event, each once, in number order: the number printed beside the name, a full stop, then the name exactly as printed. + stands for a space. If no numbers are printed, number the players yourself, from the top of the first round down.
- There is one M for every match, with the match number printed on the bracket. If none are printed, number the matches yourself, round by round, from the top down.
- M2=1-4:2-4 means: in match 2, player 1 met player 4, and player 1 won 2 frames and player 4 won 4. The player printed on top comes first, and the scores are in the same order as the players.
- M3=2-3 has no score: the match has not been played, or no score is printed.
- W3 is the winner of match 3, where that is not known yet. L3 is the loser of match 3, for a losers' bracket.

Work from the bracket itself:
- Read every match, including the ones still to be played. Leave none out and make nothing up.
- Where a number, a name or a score cannot be read, put ? in its place.
- If a score looks odd (1-0 in a race to 4, say), give it exactly as printed.

Before you answer, check your link:
- Every winner is in the match that the lines on the bracket lead to.
- Every match number from 1 to the last is there once.
- Every player in a match is in the players list.

Answer with:
1. The whole link, in a code box so that I can copy it.
2. The number of players, of matches, and of matches with a score.
3. Short questions for me about anything you were not sure of: a name, an odd score, a match with no score. When I answer, give me the whole link again with the changes.
```
