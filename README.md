# Shadow AI – solo app for War of the Ring (2nd ed)

A web app that plays the **Shadow** against you on your physical board. You play the Free Peoples and make all moves on the board, and the app tells you what the Shadow does.

## Getting started
Open `index.html` in a browser. No installation or server needed. The state is saved automatically in the browser (localStorage).

## How a turn works
1. **Turn:** Start the turn. The Shadow draws 2 cards. If the hand grows beyond 6 cards, the app tells you what to discard.
2. **Fellowship phase:** Update the Fellowship's state.
3. **Hunt:** The AI decides how many dice go in the Hunt Box and shows why.
4. **Roll:** Roll the Shadow's dice physically and enter the result. Eyes go to the Hunt Box automatically.
5. **Actions:** Make the Free Peoples' move, then press *Shadow's move*. Carry out the move on the board and press *Done*. If the move can't be made, press *Not possible* and the AI suggests the next best one.
   - *The Fellowship moved:* the app rolls the hunt for you, with modifiers and re-rolls.
   - An attack opens the **Battle** tab. There the AI calculates the chance of winning and tells you whether to continue the attack, how to play Combat cards and how to take casualties.

## How the AI thinks
- Dice are allocated by scoring each possible action. The highest priority goes to victory, bringing in Minions (Saruman, the Witch-king, the Mouth of Sauron), politics early in the game and attacks with a good chance of winning. After that come marching, mustering, Nazgûl moves and cards.
- The chance of winning is calculated with a Monte Carlo simulation of the battle.
- The map is simplified into **fronts**. A front is a Shadow army with a chain of targets, e.g. Isengard → Helm's Deep → Edoras. The AI tells you which target an army should move toward, and you pick the shortest path on the board.

## Important
The starting values in `js/data.js` (army sizes, political steps and defenders) are **approximate**. Check them against your setup in the **State** tab before the first turn. You can also correct anything there during the game.
