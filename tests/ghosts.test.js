const test = require( 'node:test' );
const assert = require( 'node:assert/strict' );
const fs = require( 'node:fs' );
const path = require( 'node:path' );
const vm = require( 'node:vm' );

const context = vm.createContext( {} );
context.window = context;
for ( const file of [ 'maze.js', 'game.js' ] ) {
  const source = fs.readFileSync( path.join( __dirname, '..', 'src', 'js', file ), 'utf8' );
  vm.runInContext( source, context );
}

test( 'six ghosts spawn on distinct traversable cells with distinct new shapes', () => {
  const game = context.createGame();
  const positions = game.ghosts.map( ( ghost ) => `${ ghost.x },${ ghost.y }` );
  const chasers = game.ghosts.filter( ( ghost ) => ghost.kind === 'chaser' );

  assert.equal( game.ghosts.length, 6 );
  assert.equal( new Set( positions ).size, 6 );
  assert.equal( chasers.length, 4 );
  assert.equal( new Set( chasers.map( ( ghost ) => ghost.shape ) ).size, 4 );
  assert.ok( game.ghosts.every( ( ghost ) => game.grid[ ghost.y ][ ghost.x ] === 0 ) );
  assert.ok( chasers.every( ( ghost ) => ghost.speed === 0.15 &&
    ghost.releaseMs >= 3000 && ghost.releaseMs <= 12000 ) );
  assert.ok( game.ghosts.slice( 0, 2 ).every( ( ghost ) => ghost.speed === 0.1 ) );
} );

test( 'chasers wait independently before moving and re-roll on a lost life', () => {
  const game = context.createGame();
  const chasers = game.ghosts.slice( 2 );
  chasers.forEach( ( ghost ) => { ghost.releaseMs = 4000; } );
  context.update( game, 3999 );
  assert.ok( chasers.every( ( ghost, index ) => ghost.x === context.GHOST_STARTS[ index + 2 ].x &&
    ghost.y === context.GHOST_STARTS[ index + 2 ].y && ghost.releaseMs === 1 ) );
  context.update( game, 1 );
  assert.ok( chasers.every( ( ghost ) => ghost.releaseMs === 0 ) );
  context.update( game, 0 );
  assert.ok( chasers.some( ( ghost, index ) => ghost.x !== context.GHOST_STARTS[ index + 2 ].x ||
    ghost.y !== context.GHOST_STARTS[ index + 2 ].y ) );

  game.pacman.x = game.ghosts[ 0 ].x;
  game.pacman.y = game.ghosts[ 0 ].y;
  context.update( game, 0 );
  assert.equal( game.lives, 2 );
  assert.ok( chasers.every( ( ghost, index ) => ghost.x === context.GHOST_STARTS[ index + 2 ].x &&
    ghost.y === context.GHOST_STARTS[ index + 2 ].y &&
    ghost.releaseMs >= 3000 && ghost.releaseMs <= 12000 ) );
} );

test( 'shortest paths cross the pen door and use tunnel wrapping', () => {
  const game = context.createGame();
  const chaser = game.ghosts[ 2 ];
  game.pacman.x = 13;
  game.pacman.y = 11;
  assert.equal( vm.runInContext( 'shortestDirection', context )( game, chaser ), 'right' );

  chaser.x = 0;
  chaser.y = 14;
  game.pacman.x = 27;
  game.pacman.y = 14;
  assert.equal( vm.runInContext( 'shortestDirection', context )( game, chaser ), 'left' );
  chaser.releaseMs = 0;
  context.update( game, 0 );
  assert.ok( chaser.x > 27 && chaser.x < 28 );

  game.pacman.x = 27.875;
  chaser.x = 0;
  assert.equal( vm.runInContext( 'shortestDirection', context )( game, chaser ), 'left' );
} );

test( 'chaser speed crosses cell centers without missing turns', () => {
  const game = context.createGame();
  const chaser = game.ghosts[ 2 ];
  chaser.releaseMs = 0;
  game.pacman.x = 13;
  game.pacman.y = 11;
  for ( let frame = 0; frame < 20; frame++ ) {
    vm.runInContext( 'moveChaser', context )( game, chaser );
  }
  assert.equal( chaser.x, 13 );
  assert.equal( chaser.y, 12 );
} );

test( 'chasers reach Pac-Man from the pen without crossing walls', () => {
  const game = context.createGame();
  const chaser = game.ghosts[ 5 ];
  chaser.releaseMs = 0;
  game.pacman.x = 1;
  game.pacman.y = 1;

  let reached = false;
  for ( let frame = 0; frame < 1000; frame++ ) {
    vm.runInContext( 'moveChaser', context )( game, chaser );
    const x = Math.round( chaser.x ) % game.grid[ 0 ].length;
    const y = Math.round( chaser.y );
    assert.notEqual( game.grid[ y ][ x ], 1 );
    if ( Math.abs( chaser.x - 1 ) < 0.5 && Math.abs( chaser.y - 1 ) < 0.5 ) {
      reached = true;
      break;
    }
  }
  assert.ok( reached );
} );
