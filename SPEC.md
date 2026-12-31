We're building a web game. It's a local multiplayer board game adaptation for two players.
There is some hidden information so it's implemented as a hot-seat game.

The game is played on a 16x5 grid, made up of two 8x5 halves which are controlled by the two players.
In some ways it is similar to Battleships. In the middle of the screen the players see the shared 16x5 game
board. This shows the information that is no longer hidden.
Each player has a private view of their half below the shared board, showing their private information.

The game is made up of three stages.

# Stage one: Building

Each player places their buildings on their half in their private view.
They have to place the following buildings:
- two Barracks (1x1 squares)
- a Catapult (L shape made of 3 cells)
- a Castle (a 2x2 square)
- a Pet (a vertical 1x2 shape)
The opponent wins if they destroy your Castle. Buildings cannot touch.

At this point nothing is visible on the shared board.

# Stage two: Exploration

The players alternate to send out 3 exploration drones each to the opponent's half.
They point on the map to set the target for the drone.
If the drone sees any part of a building, the whole building is revealed on the shared board.

# Stage three: Battle

The battle is like chess: players alternate and use a single building on each turn.

Each building has a different attack method.

- The Castle has 5 HP and cannot attack. It cannot be selected during battle.
- The Catapult (L-shaped building) has 3 HP. It can shoot anywhere. You click on the target.
- The Barracks (1x1 square) has 2 HP. It can send out soldiers in a straight line. You click on the direction.
  The soldiers automatically move on every turn and damage anything in their way. If a building
  blocks their way, they keep attacking it until it is destroyed. They can walk over your own buildings.
  If soldiers meet enemy soldiers, they are both destroyed.
- The Pet (1x2 shape) can select something in its column and move it anywhere in your own half.
  The Pet can even move itself. Movement with the Pet has to respect building rules. (No touching.)

The first player to lose their Castle loses the game.

Build the game with JavaScript, using Three.js for displaying the game boards. Create simple 3D
structures for the buildings. Make it look nice. Use a mushroom theme for everything. The name of the game
is "Clash of Mushrooms". Catapults throw spores, mushroom soldiers march, etc.
Give the two sides somewhat different models. The Pet for one side is a hedgehog.
The Pet for the other side is a crow. Make cute anymations for everything.
