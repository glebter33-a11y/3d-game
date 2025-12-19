const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = socketIo(server);

// Раздаем статические файлы
app.use(express.static(__dirname));
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

const PORT = process.env.PORT || 3000;

// Игровой мир
const gameState = {
    players: {},
    bullets: [],
    mapSize: { width: 200, height: 100, depth: 200 }
};

// Генерация случайного цвета
function getRandomColor() {
    const colors = [
        0xff0000, // Красный
        0x00ff00, // Зеленый
        0x0000ff, // Синий
        0xffff00, // Желтый
        0xff00ff, // Пурпурный
        0x00ffff  // Голубой
    ];
    return colors[Math.floor(Math.random() * colors.length)];
}

io.on('connection', (socket) => {
    console.log('🎮 Новый игрок подключился:', socket.id);

    // Создаем нового игрока
    gameState.players[socket.id] = {
        id: socket.id,
        position: {
            x: Math.random() * 100 - 50,
            y: 5,
            z: Math.random() * 100 - 50
        },
        rotation: {
            x: 0,
            y: 0,
            z: 0
        },
        health: 100,
        color: getRandomColor(),
        lastShot: 0,
        kills: 0,
        deaths: 0,
        username: `Player_${Math.floor(Math.random() * 1000)}`
    };

    // Отправляем текущее состояние новому игроку
    socket.emit('init', {
        playerId: socket.id,
        players: gameState.players,
        bullets: gameState.bullets,
        mapSize: gameState.mapSize
    });

    // Сообщаем другим о новом игроке
    socket.broadcast.emit('playerConnected', gameState.players[socket.id]);

    // Движение игрока
    socket.on('playerUpdate', (data) => {
        if (gameState.players[socket.id]) {
            gameState.players[socket.id].position = data.position;
            gameState.players[socket.id].rotation = data.rotation;
            
            // Отправляем обновление другим игрокам
            socket.broadcast.emit('playerUpdated', {
                id: socket.id,
                ...gameState.players[socket.id]
            });
        }
    });

    // Выстрел
    socket.on('playerShoot', (data) => {
        const player = gameState.players[socket.id];
        if (!player) return;

        const now = Date.now();
        if (now - player.lastShot < 300) return; // Задержка 300ms между выстрелами

        player.lastShot = now;

        const bullet = {
            id: `${socket.id}_${Date.now()}`,
            playerId: socket.id,
            position: { ...data.position },
            direction: { ...data.direction },
            velocity: 0.5,
            damage: 25,
            createdAt: now
        };

        gameState.bullets.push(bullet);
        io.emit('bulletCreated', bullet);

        // Автоудаление пули через 3 секунды
        setTimeout(() => {
            const index = gameState.bullets.findIndex(b => b.id === bullet.id);
            if (index > -1) {
                gameState.bullets.splice(index, 1);
                io.emit('bulletRemoved', bullet.id);
            }
        }, 3000);
    });

    // Попадание
    socket.on('bulletHit', (data) => {
        const { bulletId, targetId } = data;
        
        if (!gameState.players[targetId] || !gameState.players[socket.id]) return;

        // Наносим урон
        gameState.players[targetId].health -= 25;
        
        // Увеличиваем счет убийств стрелку
        if (gameState.players[targetId].health <= 0) {
            gameState.players[socket.id].kills++;
            gameState.players[targetId].deaths++;
            gameState.players[targetId].health = 100;
            
            // Респавн
            gameState.players[targetId].position = {
                x: Math.random() * 100 - 50,
                y: 5,
                z: Math.random() * 100 - 50
            };

            io.emit('playerRespawned', {
                id: targetId,
                position: gameState.players[targetId].position,
                health: 100
            });
        }

        // Удаляем пулю
        const bulletIndex = gameState.bullets.findIndex(b => b.id === bulletId);
        if (bulletIndex > -1) {
            gameState.bullets.splice(bulletIndex, 1);
            io.emit('bulletRemoved', bulletId);
        }

        // Отправляем обновление здоровья
        io.emit('playerHit', {
            targetId,
            shooterId: socket.id,
            health: gameState.players[targetId].health,
            kills: gameState.players[socket.id].kills
        });
    });

    // Отключение
    socket.on('disconnect', () => {
        console.log('👋 Игрок отключился:', socket.id);
        delete gameState.players[socket.id];
        io.emit('playerDisconnected', socket.id);
    });
});

// Очистка старых пуль
setInterval(() => {
    const now = Date.now();
    for (let i = gameState.bullets.length - 1; i >= 0; i--) {
        if (now - gameState.bullets[i].createdAt > 3000) {
            const removed = gameState.bullets.splice(i, 1)[0];
            io.emit('bulletRemoved', removed.id);
        }
    }
}, 1000);

server.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Сервер запущен на порту ${PORT}`);
    console.log(`🌐 Откройте в браузере: http://localhost:${PORT}`);
});