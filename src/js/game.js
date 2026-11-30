// game.js
// Estado y reglas. Depende de globals de maze.js: MAZE, TUNNEL_ROW,
// PACMAN_START, GHOST_STARTS.

const DIRS = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
};
const OPPOSITE = { left: 'right', right: 'left', up: 'down', down: 'up' };

const PACMAN_SPEED = 0.125; // 1/8 celda/frame -> alinea cada 8 frames
const GHOST_SPEED = 0.1;    // 1/10 celda/frame
const CHASER_SPEED = 0.15;
const GHOST_INSIDE_SPEED = 0.05;

function releaseDelay() {
  return 3000 + Math.random() * 9000;
}

// Crea una partida nueva. Copia MAZE (pristino) a game.grid para poder comer
// dots sin destruir el original, y reiniciar.
function createGame() {
  const grid = MAZE.map( ( row ) => row.slice() );
  // La celda de inicio de Pacman arranca sin dot.
  grid[ PACMAN_START.y ][ PACMAN_START.x ] = 0;

  let dots = 0;
  for ( const row of grid ) for ( const v of row ) if ( v === 2 ) dots++;

  return {
    state: 'start',
    score: 0,
    lives: 3,
    dotsRemaining: dots,
    grid,
    pacman: {
      x: PACMAN_START.x,
      y: PACMAN_START.y,
      dir: 'left',
      nextDir: null,
      speed: PACMAN_SPEED,
    },
    ghosts: GHOST_STARTS.map( ( g ) => ( {
      x: g.x,
      y: g.y,
      dir: 'up',
      speed: GHOST_INSIDE_SPEED,
      kind: g.kind,
      mode: 'inside',
      releaseMs: releaseDelay(),
    } ) ),
  };
}

function aligned( v ) {
  return Math.abs( v - Math.round( v ) ) < 1e-3;
}

// Una celda es muro para el actor dado?
//   pacman: bloqueado por pared (1) y puerta (3)
//   ghost:  bloqueado solo por pared (1)
function isWall( grid, x, y, actor ) {
  if ( y < 0 || y >= grid.length ) return true;
  if ( x < 0 || x >= grid[ 0 ].length ) return true;
  const v = grid[ y ][ x ];
  if ( v === 1 ) return true;
  if ( v === 3 && actor === 'pacman' ) return true;
  return false;
}

// Puede el actor avanzar desde (x,y) en la direccion dir?
function canMove( grid, x, y, dir, actor ) {
  const d = DIRS[ dir ];
  if ( !d ) return false;
  const tx = x + d.x;
  const ty = y + d.y;
  // Tunel: salir por un borde en la fila del tunel siempre es valido.
  if ( ty === TUNNEL_ROW && ( tx < 0 || tx >= grid[ 0 ].length ) ) return true;
  return !isWall( grid, tx, ty, actor );
}

function wrapTunnel( a, width ) {
  if ( Math.round( a.y ) === TUNNEL_ROW ) {
    if ( a.x < 0 ) a.x += width;
    else if ( a.x >= width ) a.x -= width;
  }
}

function movePacman( game ) {
  const p = game.pacman;
  const grid = game.grid;
  const width = grid[ 0 ].length;

  if ( aligned( p.x ) && aligned( p.y ) ) {
    p.x = Math.round( p.x );
    p.y = Math.round( p.y );

    // Aplicar giro pendiente si es posible.
    if ( p.nextDir && canMove( grid, p.x, p.y, p.nextDir, 'pacman' ) ) {
      p.dir = p.nextDir;
      p.nextDir = null;
    }
    // Comer dot.
    if ( grid[ p.y ][ p.x ] === 2 ) {
      grid[ p.y ][ p.x ] = 0;
      game.score += 10;
      game.dotsRemaining--;
    }
    // Si no puede seguir, se detiene en la celda.
    if ( !canMove( grid, p.x, p.y, p.dir, 'pacman' ) ) return;
  }

  const d = DIRS[ p.dir ];
  p.x += d.x * p.speed;
  p.y += d.y * p.speed;
  wrapTunnel( p, width );
}

function decideGhost( game, g ) {
  const grid = game.grid;
  const p = game.pacman;

  const options = Object.keys( DIRS ).filter(
    ( dir ) => dir !== OPPOSITE[ g.dir ] && canMove( grid, g.x, g.y, dir, 'ghost' )
  );
  // Sin salida (callejon): permitir el giro de 180.
  const choices = options.length ? options : [ '' + OPPOSITE[ g.dir ] ];

  if ( g.kind === 'hunter' ) {
    const px = Math.round( p.x );
    const py = Math.round( p.y );
    let best = choices[ 0 ];
    let bestDist = Infinity;
    for ( const dir of choices ) {
      const d = DIRS[ dir ];
      const nx = g.x + d.x;
      const ny = g.y + d.y;
      const dist = Math.abs( nx - px ) + Math.abs( ny - py );
      if ( dist < bestDist ) {
        bestDist = dist;
        best = dir;
      }
    }
    g.dir = best;
  } else {
    g.dir = choices[ Math.floor( Math.random() * choices.length ) ];
  }
}

function moveGhost( game, g ) {
  const grid = game.grid;
  const width = grid[ 0 ].length;

  if ( aligned( g.x ) && aligned( g.y ) ) {
    g.x = Math.round( g.x );
    g.y = Math.round( g.y );
    decideGhost( game, g );
    if ( !canMove( grid, g.x, g.y, g.dir, 'ghost' ) ) return;
  }

  const d = DIRS[ g.dir ];
  g.x += d.x * g.speed;
  g.y += d.y * g.speed;
  wrapTunnel( g, width );
}

function moveInsideGhost( game, g ) {
  if ( aligned( g.x ) && aligned( g.y ) ) {
    g.x = Math.round( g.x );
    g.y = Math.round( g.y );
    const choices = Object.keys( DIRS ).filter( ( dir ) => {
      const x = g.x + DIRS[ dir ].x;
      const y = g.y + DIRS[ dir ].y;
      const interior = x >= 11 && x <= 16 && y >= 13 && y <= 15;
      const doorway = ( x === 13 || x === 14 ) && y === 12;
      const exit = ( x === 13 || x === 14 ) && y === 11 && g.y === 12;
      return ( interior || g.releaseMs === 0 && ( doorway || exit ) ) &&
        !isWall( game.grid, x, y, 'ghost' );
    } );
    if ( !choices.length ) return;
    g.dir = choices[ Math.floor( Math.random() * choices.length ) ];
  }

  const direction = DIRS[ g.dir ];
  g.x += direction.x * g.speed;
  g.y += direction.y * g.speed;
  if ( aligned( g.x ) && aligned( g.y ) && Math.round( g.y ) === 11 ) {
    g.x = Math.round( g.x );
    g.y = 11;
    g.mode = 'outside';
    g.speed = g.kind === 'chaser' ? CHASER_SPEED : GHOST_SPEED;
  }
}

function shortestDirection( game, g ) {
  const grid = game.grid;
  const width = grid[ 0 ].length;
  const targetX = ( Math.round( game.pacman.x ) + width ) % width;
  const targetY = Math.round( game.pacman.y );
  const directions = [ g.dir, ...Object.keys( DIRS ).filter( ( dir ) => dir !== g.dir ) ];
  const queue = [ { x: g.x, y: g.y, first: null } ];
  const visited = new Set( [ g.y * width + g.x ] );

  for ( let index = 0; index < queue.length; index++ ) {
    const current = queue[ index ];
    if ( current.x === targetX && current.y === targetY && current.first ) {
      return current.first;
    }
    for ( const dir of directions ) {
      if ( !canMove( grid, current.x, current.y, dir, 'ghost' ) ) continue;
      const step = DIRS[ dir ];
      const x = ( current.x + step.x + width ) % width;
      const y = current.y + step.y;
      const key = y * width + x;
      if ( visited.has( key ) ) continue;
      visited.add( key );
      queue.push( { x, y, first: current.first || dir } );
    }
  }

  return canMove( grid, g.x, g.y, g.dir, 'ghost' ) ? g.dir :
    directions.find( ( dir ) => canMove( grid, g.x, g.y, dir, 'ghost' ) );
}

function enterGhostHouse( g ) {
  if ( !aligned( g.x ) || !aligned( g.y ) ||
    Math.round( g.x ) < 11 || Math.round( g.x ) > 16 ||
    Math.round( g.y ) < 13 || Math.round( g.y ) > 15 ) return false;

  g.x = Math.round( g.x );
  g.y = Math.round( g.y );
  g.mode = 'inside';
  g.speed = GHOST_INSIDE_SPEED;
  g.releaseMs = releaseDelay();
  return true;
}

function moveChaser( game, g ) {
  const width = game.grid[ 0 ].length;
  let remaining = g.speed;

  while ( remaining > 1e-9 ) {
    if ( aligned( g.x ) && aligned( g.y ) ) {
      g.x = Math.round( g.x );
      g.y = Math.round( g.y );
      g.dir = shortestDirection( game, g );
      if ( !g.dir || !canMove( game.grid, g.x, g.y, g.dir, 'ghost' ) ) return;
    }

    const direction = DIRS[ g.dir ];
    const coordinate = direction.x ? g.x : g.y;
    const step = direction.x || direction.y;
    const distance = aligned( coordinate ) ? 1 :
      step > 0 ? Math.ceil( coordinate ) - coordinate : coordinate - Math.floor( coordinate );
    const movement = Math.min( remaining, distance );
    g.x += direction.x * movement;
    g.y += direction.y * movement;
    if ( movement >= distance - 1e-9 ) {
      if ( direction.x ) g.x = Math.round( g.x );
      else g.y = Math.round( g.y );
    }
    wrapTunnel( g, width );
    if ( enterGhostHouse( g ) ) return;
    remaining -= movement;
  }
}

function resetPositions( game ) {
  const p = game.pacman;
  p.x = PACMAN_START.x;
  p.y = PACMAN_START.y;
  p.dir = 'left';
  p.nextDir = null;
  game.ghosts.forEach( ( g, i ) => {
    g.x = GHOST_STARTS[ i ].x;
    g.y = GHOST_STARTS[ i ].y;
    g.dir = 'up';
    g.speed = GHOST_INSIDE_SPEED;
    g.mode = 'inside';
    g.releaseMs = releaseDelay();
  } );
}

function collides( a, b ) {
  return Math.abs( a.x - b.x ) < 0.5 && Math.abs( a.y - b.y ) < 0.5;
}

function update( game, deltaMs = 0 ) {
  movePacman( game );
  game.ghosts.forEach( ( g ) => {
    if ( g.mode === 'inside' ) {
      g.releaseMs = Math.max( 0, g.releaseMs - deltaMs );
      moveInsideGhost( game, g );
    } else if ( g.kind === 'chaser' ) {
      moveChaser( game, g );
    } else {
      moveGhost( game, g );
      enterGhostHouse( g );
    }
  } );

  for ( const g of game.ghosts ) {
    if ( collides( game.pacman, g ) ) {
      game.lives--;
      if ( game.lives <= 0 ) {
        game.state = 'lost';
        return;
      }
      resetPositions( game );
      break;
    }
  }

  if ( game.dotsRemaining <= 0 ) game.state = 'won';
}

window.createGame = createGame;
window.update = update;
window.DIRS = DIRS;
