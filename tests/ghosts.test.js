const test = require( 'node:test' );
const assert = require( 'node:assert/strict' );
const fs = require( 'node:fs' );
const path = require( 'node:path' );
const vm = require( 'node:vm' );

const context = vm.createContext( {} );
context.window = context;
for ( const file of [ 'maze.js', 'game.js', 'render.js' ] ) {
  const source = fs.readFileSync( path.join( __dirname, '..', 'src', 'js', file ), 'utf8' );
  vm.runInContext( source, context );
}

test( 'six ghosts spawn on distinct traversable cells', () => {
  const game = context.createGame();
  const positions = game.ghosts.map( ( ghost ) => `${ ghost.x },${ ghost.y }` );
  const chasers = game.ghosts.filter( ( ghost ) => ghost.kind === 'chaser' );

  assert.equal( game.ghosts.length, 6 );
  assert.equal( new Set( positions ).size, 6 );
  assert.equal( chasers.length, 4 );
  assert.ok( game.ghosts.every( ( ghost ) => ghost.shape === undefined ) );
  assert.ok( game.ghosts.every( ( ghost ) => game.grid[ ghost.y ][ ghost.x ] === 0 ) );
  assert.ok( chasers.every( ( ghost ) => ghost.speed === 0.15 &&
    ghost.releaseMs >= 3000 && ghost.releaseMs <= 12000 ) );
  assert.ok( game.ghosts.slice( 0, 2 ).every( ( ghost ) => ghost.speed === 0.1 ) );
} );

test( 'all ghosts share a silhouette and only chasers have a neon blue glow', () => {
  const fills = [];
  let pathCommands = [];
  const ctx = {
    shadowBlur: 0,
    shadowColor: '#000000',
    fillRect() {},
    fillText() {},
    stroke() {},
    beginPath() { pathCommands = []; },
    moveTo() { pathCommands.push( 'moveTo' ); },
    lineTo() { pathCommands.push( 'lineTo' ); },
    arc() { pathCommands.push( 'arc' ); },
    closePath() { pathCommands.push( 'closePath' ); },
    save() { this.savedShadow = { blur: this.shadowBlur, color: this.shadowColor }; },
    restore() {
      this.shadowBlur = this.savedShadow.blur;
      this.shadowColor = this.savedShadow.color;
    },
    fill() {
      fills.push( {
        color: this.fillStyle,
        blur: this.shadowBlur,
        shadowColor: this.shadowColor,
        path: pathCommands.slice(),
      } );
    },
  };

  context.draw( ctx, context.createGame(), 0 );
  const bodyColors = [ '#ff0000', '#00ffff', '#00aaff' ];
  const bodies = fills.filter( ( fill ) => bodyColors.includes( fill.color ) );
  assert.deepEqual( bodies.map( ( fill ) => fill.color ),
    [ '#ff0000', '#00ffff', '#00aaff', '#00aaff', '#00aaff', '#00aaff' ] );
  assert.ok( bodies.every( ( fill ) => fill.path.join( ',' ) === bodies[ 0 ].path.join( ',' ) ) );
  assert.deepEqual( bodies.map( ( fill ) => fill.blur ), [ 0, 0, 8, 8, 8, 8 ] );
  assert.ok( bodies.slice( 2 ).every( ( fill ) => fill.shadowColor === '#00aaff' ) );
  assert.ok( fills.filter( ( fill ) => fill.color === '#fff' ).every( ( fill ) => fill.blur === 0 ) );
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
