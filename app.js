const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const healthDisplay = document.getElementById('health');
const playersDisplay = document.getElementById('players');
const playerCountDisplay = document.getElementById('playerCount');

// Подключение к серверу
const socket = io();

// Состояние игры
const gameState = {
    players: {},
    bullets: [],
    currentPlayerId: null,
    keys: {},
    mouse: { x: 0, y: 0 },
    canvasOffset: canvas.getBoundingClientRect()
};

// Обработчики клавиш
window.addEventListener('keydown', (e) => {
    gameState.keys[e.key.toLowerCase()] = true;
});

window.addEventListener('keyup', (e) => {
    gameState.keys[e.key.toLowerCase()] = false;
});

// Обработчик мыши
canvas.addEventListener('mousemove', (e) => {
    gameState.mouse.x = e.clientX - gameState.canvasOffset.left;
    gameState.mouse.y = e.clientY - gameState.canvasOffset.top;
});

canvas.addEventListener('click', (e) => {
    if (gameState.currentPlayerId && gameState.players[gameState.currentPlayerId]) {
        const player = gameState.players[gameState.currentPlayerId];
        const angle = Math.atan2(
            gameState.mouse.y - player.y,
            gameState.mouse.x - player.x
        );
        
        socket.emit('playerShoot', {
            x: player.x + Math.cos(angle) * 20,
            y: player.y + Math.sin(angle) * 20,
            rotation: angle
        });
    }
});

// Сокет события
socket.on('currentPlayers', (players) => {
    gameState.players = players;
    gameState.currentPlayerId = socket.id;
    updatePlayerCount();
});

socket.on('newPlayer', (player) => {
    gameState.players[player.id] = player;
    updatePlayerCount();
});

socket.on('playerMoved', (player) => {
    if (gameState.players[player.id]) {
        gameState.players[player.id] = player;
    }
});

socket.on('playerDisconnected', (playerId) => {
    delete gameState.players[playerId];
    updatePlayerCount();
});

socket.on('currentBullets', (bullets) => {
    gameState.bullets = bullets;
});

socket.on('bulletCreated', (bullet) => {
    gameState.bullets.push(bullet);
});

socket.on('bulletRemoved', (bulletId) => {
    gameState.bullets = gameState.bullets.filter(b => b.id !== bulletId);
});

socket.on('playerHit', (data) => {
    if (data.playerId === gameState.currentPlayerId) {
        healthDisplay.textContent = `Здоровье: ${data.health}%`;
        healthDisplay.style.color = data.health > 50 ? '#00ff00' : 
                                   data.health > 25 ? '#ffff00' : '#ff0000';
    }
});

socket.on('playerRespawned', (player) => {
    gameState.players[player.id] = player;
    if (player.id === gameState.currentPlayerId) {
        healthDisplay.textContent = 'Здоровье: 100%';
        healthDisplay.style.color = '#00ff00';
    }
});

// Обновление счетчика игроков
function updatePlayerCount() {
    const count = Object.keys(gameState.players).length;
    playersDisplay.textContent = `Игроков онлайн: ${count}`;
    playerCountDisplay.textContent = `Игроков в игре: ${count}`;
}

// Рисование игрока
function drawPlayer(player, isCurrentPlayer = false) {
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.rotation);
    
    // Тело игрока
    ctx.fillStyle = player.color;
    ctx.fillRect(-15, -15, 30, 30);
    
    // Оружие
    ctx.fillStyle = '#333';
    ctx.fillRect(10, -5, 20, 10);
    
    // Обводка для текущего игрока
    if (isCurrentPlayer) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.strokeRect(-16, -16, 32, 32);
    }
    
    // Здоровье
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(-15, -20, 30, 3);
    ctx.fillStyle = '#00ff00';
    ctx.fillRect(-15, -20, (player.health / 100) * 30, 3);
    
    ctx.restore();
}

// Рисование пули
function drawBullet(bullet) {
    ctx.save();
    ctx.translate(bullet.x, bullet.y);
    ctx.rotate(bullet.rotation);
    
    ctx.fillStyle = '#ffff00';
    ctx.fillRect(0, -2, 10, 4);
    
    ctx.restore();
}

// Проверка столкновений
function checkCollisions() {
    const player = gameState.players[gameState.currentPlayerId];
    if (!player) return;

    gameState.bullets.forEach(bullet => {
        if (bullet.playerId !== gameState.currentPlayerId) {
            const dx = player.x - bullet.x;
            const dy = player.y - bullet.y;
            const distance = Math.sqrt(dx * dx + dy * dy);
            
            if (distance < 20) {
                socket.emit('bulletHit', {
                    bulletId: bullet.id,
                    playerId: gameState.currentPlayerId
                });
            }
        }
    });
}

// Обновление игры
function update() {
    const player = gameState.players[gameState.currentPlayerId];
    if (!player) return;

    // Обновление позиции мыши
    gameState.canvasOffset = canvas.getBoundingClientRect();
    
    // Рассчет угла к мыши
    player.rotation = Math.atan2(
        gameState.mouse.y - player.y,
        gameState.mouse.x - player.x
    );

    // Движение
    const speed = 5;
    if (gameState.keys['w']) player.y -= speed;
    if (gameState.keys['s']) player.y += speed;
    if (gameState.keys['a']) player.x -= speed;
    if (gameState.keys['d']) player.x += speed;

    // Ограничение в пределах карты
    player.x = Math.max(15, Math.min(785, player.x));
    player.y = Math.max(15, Math.min(585, player.y));

    // Отправка движения на сервер
    socket.emit('playerMovement', {
        x: player.x,
        y: player.y,
        rotation: player.rotation
    });

    checkCollisions();
}

// Отрисовка игры
function render() {
    // Очистка canvas
    ctx.fillStyle = '#0f1525';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Рисование сетки
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    
    for (let x = 0; x < canvas.width; x += 50) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
    }
    
    for (let y = 0; y < canvas.height; y += 50) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
    }

    // Рисование пуль
    gameState.bullets.forEach(bullet => {
        drawBullet(bullet);
        
        // Обновление позиции пули
        bullet.x += Math.cos(bullet.rotation) * 10;
        bullet.y += Math.sin(bullet.rotation) * 10;
    });

    // Рисование игроков
    Object.values(gameState.players).forEach(player => {
        drawPlayer(player, player.id === gameState.currentPlayerId);
    });

    // Рисование прицела
    ctx.beginPath();
    ctx.arc(gameState.mouse.x, gameState.mouse.y, 5, 0, Math.PI * 2);
    ctx.strokeStyle = '#00ffcc';
    ctx.lineWidth = 2;
    ctx.stroke();
    
    ctx.beginPath();
    ctx.moveTo(gameState.mouse.x - 10, gameState.mouse.y);
    ctx.lineTo(gameState.mouse.x + 10, gameState.mouse.y);
    ctx.moveTo(gameState.mouse.x, gameState.mouse.y - 10);
    ctx.lineTo(gameState.mouse.x, gameState.mouse.y + 10);
    ctx.stroke();
}

// Игровой цикл
function gameLoop() {
    update();
    render();
    requestAnimationFrame(gameLoop);
}

// Запуск игры
gameLoop();

// Обновление позиции canvas при ресайзе
window.addEventListener('resize', () => {
    gameState.canvasOffset = canvas.getBoundingClientRect();
});