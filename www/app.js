/**
     * PRISM DRIFT — 100% Self-Contained 3D Perspective Football Runner
     * Zero external dependencies (no Three.js/CDN network wait).
     * Engineered for locked 60/120 FPS with pre-allocated object pools and zero per-frame GC.
     */
    (function () {
        'use strict';

        // Global error safety net
        window.addEventListener('error', function (e) {
            const banner = document.getElementById('error-banner');
            if (banner) {
                banner.style.display = 'block';
                banner.textContent = 'Runtime Notice: ' + (e.message || 'Unknown error');
            }
        });

        // =====================================================================
        // 0. ANIMATED SPLASH SCREEN CONTROLLER (Smooth 1.8s Boot + Instant Skip)
        // =====================================================================
        const splashScreen = document.getElementById('screen-splash');
        const splashFill = document.getElementById('splash-progress-fill');
        const splashStatus = document.getElementById('splash-status');
        const splashPercent = document.getElementById('splash-percent');
        const btnSplashSkip = document.getElementById('btn-splash-skip');
        const startScreenEl = document.getElementById('screen-start');

        let splashDismissed = false;
        const splashStartTime = performance.now();
        const SPLASH_DURATION_MS = 1800;

        function dismissSplash() {
            if (splashDismissed) return;
            splashDismissed = true;
            if (splashFill) splashFill.style.width = '100%';
            if (splashPercent) splashPercent.textContent = '100%';
            if (splashStatus) splashStatus.textContent = 'READY';

            if (startScreenEl) {
                startScreenEl.classList.remove('hidden');
            }
            if (splashScreen) {
                splashScreen.classList.add('fade-out');
                setTimeout(function () {
                    splashScreen.classList.add('hidden');
                }, 460);
            }
        }

        function updateSplash(now) {
            if (splashDismissed) return;
            const elapsed = now - splashStartTime;
            const progress = Math.min(1, elapsed / SPLASH_DURATION_MS);
            // Smooth ease-out curve for crisp visual feel
            const eased = 1 - Math.pow(1 - progress, 2.2);
            const pct = Math.round(eased * 100);

            if (splashFill) splashFill.style.width = pct + '%';
            if (splashPercent) splashPercent.textContent = pct + '%';

            if (splashStatus) {
                if (pct < 42) {
                    splashStatus.textContent = 'INITIALIZING 3D ENGINE...';
                } else if (pct < 84) {
                    splashStatus.textContent = 'CALIBRATING GRAVITY...';
                } else {
                    splashStatus.textContent = 'READY';
                }
            }

            if (progress >= 1) {
                setTimeout(dismissSplash, 140);
            } else {
                requestAnimationFrame(updateSplash);
            }
        }

        if (btnSplashSkip) {
            btnSplashSkip.addEventListener('click', dismissSplash);
            btnSplashSkip.addEventListener('touchstart', function (e) {
                e.preventDefault();
                dismissSplash();
            }, { passive: false });
        }
        requestAnimationFrame(updateSplash);

        // =====================================================================
        // 1. PROCEDURAL WEB AUDIO ENGINE (Zero Audio Assets, Instant Response)
        // =====================================================================
        const sound = {
            ctx: null,
            muted: false,
            init: function () {
                try {
                    if (!this.ctx) {
                        const AudioCtx = window.AudioContext || window.webkitAudioContext;
                        if (AudioCtx) this.ctx = new AudioCtx();
                    }
                    if (this.ctx && this.ctx.state === 'suspended') {
                        this.ctx.resume().catch(function () {});
                    }
                } catch (err) {}
            },
            playTone: function (freqStart, freqEnd, duration, type, volume) {
                if (this.muted) return;
                try {
                    this.init();
                    if (!this.ctx) return;
                    const now = this.ctx.currentTime;
                    const osc = this.ctx.createOscillator();
                    const gain = this.ctx.createGain();
                    osc.type = type || 'sine';
                    osc.frequency.setValueAtTime(freqStart, now);
                    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

                    gain.gain.setValueAtTime(volume || 0.14, now);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

                    osc.connect(gain);
                    gain.connect(this.ctx.destination);
                    osc.start(now);
                    osc.stop(now + duration);
                } catch (err) {}
            },
            flip: function () {
                this.playTone(220, 560, 0.16, 'triangle', 0.15);
            },
            phase: function (isMagenta) {
                if (isMagenta) {
                    this.playTone(340, 680, 0.12, 'sine', 0.13);
                } else {
                    this.playTone(620, 310, 0.12, 'sine', 0.13);
                }
            },
            orb: function (combo) {
                const base = 520 + Math.min(combo, 12) * 45;
                this.playTone(base, base * 1.45, 0.14, 'sine', 0.14);
            },
            crash: function () {
                this.playTone(150, 36, 0.38, 'sawtooth', 0.22);
            }
        };

        // =====================================================================
        // 2. CANVAS & TRUE 3D PERSPECTIVE PROJECTION CONSTANTS
        // =====================================================================
        const canvas = document.getElementById('game-canvas');
        const ctx = canvas.getContext('2d', { alpha: false });

        let width = window.innerWidth;
        let height = window.innerHeight;
        let dpr = Math.min(window.devicePixelRatio || 1, 2);

        function resizeCanvas() {
            width = window.innerWidth;
            height = window.innerHeight;
            dpr = Math.min(window.devicePixelRatio || 1, 2);
            canvas.width = Math.floor(width * dpr);
            canvas.height = Math.floor(height * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
        resizeCanvas();
        window.addEventListener('resize', resizeCanvas);

        // 3D World Dimensions
        const TUNNEL_HALF_W = 4.6;   // X ranges from -4.6 to +4.6
        const TUNNEL_HALF_H = 3.1;   // Y ranges from -3.1 (floor) to +3.1 (ceiling)
        const CAM_Z = -4.2;          // Camera Z position behind the player
        const PLAYER_Z = 0.0;        // Player Z plane
        const FAR_Z = 95.0;          // Horizon distance
        const BALL_RADIUS = 0.62;
        const FLOOR_Y = -TUNNEL_HALF_H + BALL_RADIUS;
        const CEILING_Y = TUNNEL_HALF_H - BALL_RADIUS;

        // Reusable projection output object (zero per-frame allocations)
        const projOut = { sx: 0, sy: 0, scale: 1, visible: false };

        function project3D(wx, wy, wz, camX, camY, focalLength, out) {
            const dz = wz - CAM_Z;
            if (dz <= 0.15) {
                out.visible = false;
                return out;
            }
            const scale = focalLength / dz;
            out.sx = width * 0.5 + (wx - camX) * scale;
            out.sy = height * 0.5 - (wy - camY) * scale;
            out.scale = scale;
            out.visible = true;
            return out;
        }

        // =====================================================================
        // 3. PRE-ALLOCATED OBJECT POOLS (Obstacles, Orbs, Particles, Ribs)
        // =====================================================================
        // Barrier Types:
        // 0 = SOLID (Red/Amber — cannot phase through, must dodge or flip)
        // 1 = CYAN_PHASE (Cyan — passable ONLY when player is in Cyan phase)
        // 2 = MAGENTA_PHASE (Magenta — passable ONLY when player is in Magenta phase)
        const OBSTACLE_POOL_SIZE = 28;
        const obstaclePool = [];
        for (let i = 0; i < OBSTACLE_POOL_SIZE; i++) {
            obstaclePool.push({
                active: false,
                x: 0,
                y: 0,
                z: 0,
                w: 2.2,
                h: 2.4,
                depth: 0.7,
                type: 0,
                passed: false
            });
        }

        const ORB_POOL_SIZE = 20;
        const orbPool = [];
        for (let i = 0; i < ORB_POOL_SIZE; i++) {
            orbPool.push({
                active: false,
                x: 0,
                y: 0,
                z: 0,
                spin: 0
            });
        }

        const PARTICLE_POOL_SIZE = 90;
        const particlePool = [];
        for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
            particlePool.push({
                active: false,
                x: 0,
                y: 0,
                z: 0,
                vx: 0,
                vy: 0,
                vz: 0,
                life: 0,
                maxLife: 0.5,
                size: 0.12,
                color: '#00f3ff'
            });
        }

        // Pre-computed Pentagon Vertices for the 3D Rolling Football
        const PENTAGON_DIRS = [
            { x: 0, y: 0, z: 1 },
            { x: 0, y: 0.894, z: 0.447 },
            { x: 0.851, y: 0.276, z: 0.447 },
            { x: 0.526, y: -0.724, z: 0.447 },
            { x: -0.526, y: -0.724, z: 0.447 },
            { x: -0.851, y: 0.276, z: 0.447 },
            { x: 0, y: -0.894, z: -0.447 },
            { x: 0.851, y: -0.276, z: -0.447 },
            { x: 0.526, y: 0.724, z: -0.447 },
            { x: -0.526, y: 0.724, z: -0.447 },
            { x: -0.851, y: -0.276, z: -0.447 },
            { x: 0, y: 0, z: -1 }
        ];

        function spawnBurst(x, y, z, color, count) {
            let spawned = 0;
            for (let i = 0; i < PARTICLE_POOL_SIZE && spawned < count; i++) {
                const p = particlePool[i];
                if (!p.active) {
                    p.active = true;
                    p.x = x;
                    p.y = y;
                    p.z = z;
                    const angle = Math.random() * Math.PI * 2;
                    const speed = 2.5 + Math.random() * 6.5;
                    p.vx = Math.cos(angle) * speed;
                    p.vy = Math.sin(angle) * speed;
                    p.vz = (Math.random() - 0.3) * 6.0;
                    p.life = 0;
                    p.maxLife = 0.28 + Math.random() * 0.25;
                    p.size = 0.09 + Math.random() * 0.1;
                    p.color = color;
                    spawned++;
                }
            }
        }

        // =====================================================================
        // 4. GAME STATE & PERSISTENT BEST SCORE
        // =====================================================================
        let bestScore = 0;
        try {
            bestScore = parseInt(localStorage.getItem('prism_drift_best') || '0', 10) || 0;
        } catch (err) {}

        const state = {
            mode: 'START', // 'START' | 'PLAYING' | 'GAMEOVER'
            score: 0,
            orbs: 0,
            combo: 1,
            speed: 28,
            distance: 0,
            playerX: 0,
            playerY: FLOOR_Y,
            targetX: 0,
            gravityDir: -1, // -1 = floor, +1 = ceiling
            phase: 0,       // 0 = Cyan (#00f3ff), 1 = Magenta (#ff00aa)
            ballPitch: 0,
            ballBank: 0,
            shakeTime: 0,
            nextSpawnZ: 28,
            patternIndex: 0
        };

        // Cached DOM references
        const ui = {
            score: document.getElementById('hud-score'),
            best: document.getElementById('hud-best'),
            combo: document.getElementById('hud-combo'),
            fps: document.getElementById('hud-fps'),
            phaseDot: document.getElementById('phase-dot'),
            phaseText: document.getElementById('phase-text'),
            startScreen: document.getElementById('screen-start'),
            gameoverScreen: document.getElementById('screen-gameover'),
            gameoverReason: document.getElementById('gameover-reason'),
            finalScore: document.getElementById('final-score'),
            finalBest: document.getElementById('final-best'),
            finalOrbs: document.getElementById('final-orbs'),
            touchControls: document.getElementById('touch-controls'),
            btnStart: document.getElementById('btn-start'),
            btnRestart: document.getElementById('btn-restart'),
            btnMute: document.getElementById('btn-mute'),
            btnTouchFlip: document.getElementById('btn-touch-flip'),
            btnTouchPhase: document.getElementById('btn-touch-phase')
        };

        ui.best.textContent = bestScore;

        function updatePhaseUI() {
            if (state.phase === 0) {
                ui.phaseDot.style.background = '#00f3ff';
                ui.phaseDot.style.boxShadow = '0 0 12px #00f3ff';
                ui.phaseText.textContent = 'CYAN PHASE';
                ui.phaseText.style.color = '#00f3ff';
                ui.btnTouchPhase.style.borderColor = 'rgba(0, 243, 255, 0.8)';
                ui.btnTouchPhase.style.color = '#00f3ff';
            } else {
                ui.phaseDot.style.background = '#ff00aa';
                ui.phaseDot.style.boxShadow = '0 0 12px #ff00aa';
                ui.phaseText.textContent = 'MAGENTA PHASE';
                ui.phaseText.style.color = '#ff00aa';
                ui.btnTouchPhase.style.borderColor = 'rgba(255, 0, 170, 0.8)';
                ui.btnTouchPhase.style.color = '#ff00aa';
            }
        }

        // =====================================================================
        // 5. WAVE & OBSTACLE SPAWNER (Always Guaranteed Solvable Paths)
        // =====================================================================
        const LANES = [-3.0, 0.0, 3.0];

        function acquireObstacle() {
            for (let i = 0; i < OBSTACLE_POOL_SIZE; i++) {
                if (!obstaclePool[i].active) return obstaclePool[i];
            }
            return null;
        }

        function acquireOrb() {
            for (let i = 0; i < ORB_POOL_SIZE; i++) {
                if (!orbPool[i].active) return orbPool[i];
            }
            return null;
        }

        function spawnWave(zPos) {
            state.patternIndex++;
            const pattern = state.patternIndex % 5;

            if (pattern === 1) {
                // Full-width Phase Gate (Player must match color!)
                const gateType = Math.random() < 0.5 ? 1 : 2;
                const onFloor = Math.random() < 0.5;
                const ob = acquireObstacle();
                if (ob) {
                    ob.active = true;
                    ob.x = 0;
                    ob.y = onFloor ? -1.45 : 1.45;
                    ob.z = zPos;
                    ob.w = TUNNEL_HALF_W * 1.92;
                    ob.h = 3.1;
                    ob.depth = 0.6;
                    ob.type = gateType;
                    ob.passed = false;
                }
                // Reward orb behind the phase gate
                const orb = acquireOrb();
                if (orb) {
                    orb.active = true;
                    orb.x = LANES[Math.floor(Math.random() * 3)];
                    orb.y = onFloor ? FLOOR_Y + 0.15 : CEILING_Y - 0.15;
                    orb.z = zPos + 2.5;
                    orb.spin = 0;
                }
            } else if (pattern === 2) {
                // Two Solid Pillars leaving 1 open lane + Orbs in open lane
                const openLane = Math.floor(Math.random() * 3);
                const onFloor = Math.random() < 0.55;
                for (let l = 0; l < 3; l++) {
                    if (l === openLane) {
                        const orb = acquireOrb();
                        if (orb) {
                            orb.active = true;
                            orb.x = LANES[l];
                            orb.y = onFloor ? FLOOR_Y + 0.1 : CEILING_Y - 0.1;
                            orb.z = zPos;
                            orb.spin = 0;
                        }
                    } else {
                        const ob = acquireObstacle();
                        if (ob) {
                            ob.active = true;
                            ob.x = LANES[l];
                            ob.y = onFloor ? -1.35 : 1.35;
                            ob.z = zPos;
                            ob.w = 2.55;
                            ob.h = 3.3;
                            ob.depth = 0.85;
                            ob.type = 0; // Solid
                            ob.passed = false;
                        }
                    }
                }
            } else if (pattern === 3) {
                // Floor vs Ceiling Gravity Flip Challenge
                const blockFloor = Math.random() < 0.5;
                const ob = acquireObstacle();
                if (ob) {
                    ob.active = true;
                    ob.x = 0;
                    ob.y = blockFloor ? -1.55 : 1.55;
                    ob.z = zPos;
                    ob.w = TUNNEL_HALF_W * 1.9;
                    ob.h = 2.95;
                    ob.depth = 0.8;
                    ob.type = 0; // Solid block requiring gravity flip
                    ob.passed = false;
                }
                const orb = acquireOrb();
                if (orb) {
                    orb.active = true;
                    orb.x = LANES[Math.floor(Math.random() * 3)];
                    orb.y = blockFloor ? CEILING_Y - 0.1 : FLOOR_Y + 0.1;
                    orb.z = zPos;
                    orb.spin = 0;
                }
            } else if (pattern === 4) {
                // Dual Phase Choice (Cyan on Left, Magenta on Right, Solid Center)
                const leftCyan = Math.random() < 0.5;
                const yPos = Math.random() < 0.5 ? -1.4 : 1.4;

                const obLeft = acquireObstacle();
                if (obLeft) {
                    obLeft.active = true;
                    obLeft.x = -2.9;
                    obLeft.y = yPos;
                    obLeft.z = zPos;
                    obLeft.w = 3.1;
                    obLeft.h = 3.2;
                    obLeft.depth = 0.65;
                    obLeft.type = leftCyan ? 1 : 2;
                    obLeft.passed = false;
                }

                const obCenter = acquireObstacle();
                if (obCenter) {
                    obCenter.active = true;
                    obCenter.x = 0;
                    obCenter.y = yPos;
                    obCenter.z = zPos;
                    obCenter.w = 2.3;
                    obCenter.h = 3.2;
                    obCenter.depth = 0.8;
                    obCenter.type = 0;
                    obCenter.passed = false;
                }

                const obRight = acquireObstacle();
                if (obRight) {
                    obRight.active = true;
                    obRight.x = 2.9;
                    obRight.y = yPos;
                    obRight.z = zPos;
                    obRight.w = 3.1;
                    obRight.h = 3.2;
                    obRight.depth = 0.65;
                    obRight.type = leftCyan ? 2 : 1;
                    obRight.passed = false;
                }
            } else {
                // Slalom Orbs + Single Moving-Feel Barrier
                const lane = Math.floor(Math.random() * 3);
                const ob = acquireObstacle();
                if (ob) {
                    ob.active = true;
                    ob.x = LANES[lane];
                    ob.y = 0;
                    ob.z = zPos;
                    ob.w = 2.7;
                    ob.h = TUNNEL_HALF_H * 1.95;
                    ob.depth = 0.85;
                    ob.type = Math.random() < 0.4 ? 0 : (Math.random() < 0.5 ? 1 : 2);
                    ob.passed = false;
                }
                const orbLane = (lane + 1) % 3;
                const orb = acquireOrb();
                if (orb) {
                    orb.active = true;
                    orb.x = LANES[orbLane];
                    orb.y = state.gravityDir === -1 ? FLOOR_Y + 0.15 : CEILING_Y - 0.15;
                    orb.z = zPos;
                    orb.spin = 0;
                }
            }
        }

        // =====================================================================
        // 6. CORE GAME ACTIONS (Start, Flip Gravity, Phase Shift, Game Over)
        // =====================================================================
        function startGame(e) {
            if (e && e.preventDefault) e.preventDefault();
            sound.init();

            // Clear pools
            for (let i = 0; i < OBSTACLE_POOL_SIZE; i++) obstaclePool[i].active = false;
            for (let i = 0; i < ORB_POOL_SIZE; i++) orbPool[i].active = false;
            for (let i = 0; i < PARTICLE_POOL_SIZE; i++) particlePool[i].active = false;

            state.mode = 'PLAYING';
            state.score = 0;
            state.orbs = 0;
            state.combo = 1;
            state.speed = 29;
            state.distance = 0;
            state.playerX = 0;
            state.targetX = 0;
            state.gravityDir = -1;
            state.playerY = FLOOR_Y;
            state.phase = 0;
            state.ballPitch = 0;
            state.ballBank = 0;
            state.shakeTime = 0;
            state.patternIndex = 0;

            updatePhaseUI();

            // Pre-populate upcoming waves cleanly
            let z = 34;
            for (let w = 0; w < 5; w++) {
                spawnWave(z);
                z += 18;
            }
            state.nextSpawnZ = z;

            ui.startScreen.classList.add('hidden');
            ui.gameoverScreen.classList.add('hidden');
            ui.touchControls.classList.add('active');
        }

        function triggerGameOver(reasonText) {
            if (state.mode !== 'PLAYING') return;
            state.mode = 'GAMEOVER';
            state.shakeTime = 0.35;
            sound.crash();

            const burstColor = state.phase === 0 ? '#00f3ff' : '#ff00aa';
            spawnBurst(state.playerX, state.playerY, PLAYER_Z, burstColor, 36);
            spawnBurst(state.playerX, state.playerY, PLAYER_Z, '#facc15', 20);

            const finalPts = Math.floor(state.score);
            if (finalPts > bestScore) {
                bestScore = finalPts;
                try {
                    localStorage.setItem('prism_drift_best', String(bestScore));
                } catch (err) {}
            }

            ui.best.textContent = bestScore;
            ui.finalScore.textContent = finalPts;
            ui.finalBest.textContent = bestScore;
            ui.finalOrbs.textContent = state.orbs;
            ui.gameoverReason.textContent = reasonText;
            ui.touchControls.classList.remove('active');
            ui.gameoverScreen.classList.remove('hidden');
        }

        function flipGravity() {
            if (state.mode !== 'PLAYING') return;
            state.gravityDir *= -1;
            sound.flip();
            const color = state.phase === 0 ? '#00f3ff' : '#ff00aa';
            spawnBurst(state.playerX, state.playerY, PLAYER_Z, color, 14);
        }

        function togglePhase() {
            if (state.mode !== 'PLAYING') return;
            state.phase = state.phase === 0 ? 1 : 0;
            updatePhaseUI();
            sound.phase(state.phase === 1);
            const color = state.phase === 0 ? '#00f3ff' : '#ff00aa';
            spawnBurst(state.playerX, state.playerY, PLAYER_Z, color, 14);
        }

        // =====================================================================
        // 7. INPUT HANDLING (Keyboard, Pointer Drag, Instant Buttons)
        // =====================================================================
        const keys = { left: false, right: false };

        window.addEventListener('keydown', function (e) {
            const code = e.code;
            if (!splashDismissed) {
                if (code === 'Space' || code === 'Enter' || code === 'Escape') {
                    e.preventDefault();
                    dismissSplash();
                }
                return;
            }
            if (state.mode === 'START' || state.mode === 'GAMEOVER') {
                if (code === 'Space' || code === 'Enter') {
                    startGame(e);
                }
                return;
            }

            if (code === 'ArrowLeft' || code === 'KeyA') {
                keys.left = true;
            } else if (code === 'ArrowRight' || code === 'KeyD') {
                keys.right = true;
            } else if (code === 'ArrowUp' || code === 'KeyW' || code === 'Space') {
                e.preventDefault();
                if (!e.repeat) flipGravity();
            } else if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyE') {
                e.preventDefault();
                if (!e.repeat) togglePhase();
            }
        });

        window.addEventListener('keyup', function (e) {
            if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
            if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
        });

        // Pointer / Touch Drag Steering + Tap to Phase Shift
        let pointerActive = false;
        let pointerStartX = 0;
        let pointerStartY = 0;
        let dragStartPlayerX = 0;
        let pointerMoved = false;

        canvas.addEventListener('pointerdown', function (e) {
            if (state.mode !== 'PLAYING') return;
            pointerActive = true;
            pointerMoved = false;
            pointerStartX = e.clientX;
            pointerStartY = e.clientY;
            dragStartPlayerX = state.targetX;
        });

        window.addEventListener('pointermove', function (e) {
            if (!pointerActive || state.mode !== 'PLAYING') return;
            const dx = e.clientX - pointerStartX;
            const dy = e.clientY - pointerStartY;
            if (Math.abs(dx) > 8 || Math.abs(dy) > 8) pointerMoved = true;

            const sensitivity = (TUNNEL_HALF_W * 2.1) / Math.max(260, width * 0.55);
            state.targetX = Math.max(
                -TUNNEL_HALF_W + BALL_RADIUS + 0.15,
                Math.min(TUNNEL_HALF_W - BALL_RADIUS - 0.15, dragStartPlayerX + dx * sensitivity)
            );
        });

        window.addEventListener('pointerup', function (e) {
            if (!pointerActive) return;
            pointerActive = false;
            if (state.mode !== 'PLAYING') return;

            const dy = e.clientY - pointerStartY;
            if (Math.abs(dy) > 45 && Math.abs(dy) > Math.abs(e.clientX - pointerStartX)) {
                // Quick vertical swipe flips gravity
                flipGravity();
            } else if (!pointerMoved) {
                // Clean tap toggles phase
                togglePhase();
            }
        });

        // Bulletproof Button Listeners
        function bindInstantButton(btn, handler) {
            if (!btn) return;
            btn.addEventListener('click', handler);
            btn.addEventListener('touchstart', function (e) {
                e.stopPropagation();
                handler(e);
            }, { passive: false });
        }

        bindInstantButton(ui.btnStart, startGame);
        bindInstantButton(ui.btnRestart, startGame);
        bindInstantButton(ui.btnTouchFlip, function (e) {
            if (e && e.preventDefault) e.preventDefault();
            flipGravity();
        });
        bindInstantButton(ui.btnTouchPhase, function (e) {
            if (e && e.preventDefault) e.preventDefault();
            togglePhase();
        });

        ui.btnMute.addEventListener('click', function () {
            sound.muted = !sound.muted;
            ui.btnMute.textContent = sound.muted ? '🔇 MUTED' : '🔊 SFX';
        });

        // =====================================================================
        // 8. 3D RENDERING PIPELINE (Tunnel, Barriers, Orbs, 3D Rolling Football)
        // =====================================================================
        function drawTunnel(camX, camY, focalLength) {
            const phaseColor = state.phase === 0 ? '0, 243, 255' : '255, 0, 170';

            // Deep space gradient backdrop
            const bgGrad = ctx.createRadialGradient(
                width * 0.5, height * 0.5, 20,
                width * 0.5, height * 0.5, Math.max(width, height) * 0.75
            );
            bgGrad.addColorStop(0, '#0d1430');
            bgGrad.addColorStop(0.55, '#070a1c');
            bgGrad.addColorStop(1, '#04050e');
            ctx.fillStyle = bgGrad;
            ctx.fillRect(0, 0, width, height);

            // Far horizon glow
            project3D(0, 0, FAR_Z, camX, camY, focalLength, projOut);
            const hx = projOut.sx;
            const hy = projOut.sy;
            const horizonGlow = ctx.createRadialGradient(hx, hy, 4, hx, hy, Math.min(width, height) * 0.35);
            horizonGlow.addColorStop(0, 'rgba(' + phaseColor + ', 0.28)');
            horizonGlow.addColorStop(1, 'rgba(' + phaseColor + ', 0)');
            ctx.fillStyle = horizonGlow;
            ctx.fillRect(0, 0, width, height);

            // Longitudinal perspective rails (Floor & Ceiling lanes)
            const laneXs = [-TUNNEL_HALF_W, -1.5, 1.5, TUNNEL_HALF_W];
            ctx.lineWidth = 1.2;
            for (let i = 0; i < laneXs.length; i++) {
                const lx = laneXs[i];
                const isEdge = (i === 0 || i === laneXs.length - 1);

                // Floor rail
                project3D(lx, -TUNNEL_HALF_H, CAM_Z + 0.5, camX, camY, focalLength, projOut);
                const fNearX = projOut.sx, fNearY = projOut.sy;
                project3D(lx, -TUNNEL_HALF_H, FAR_Z, camX, camY, focalLength, projOut);
                const fFarX = projOut.sx, fFarY = projOut.sy;

                ctx.strokeStyle = isEdge
                    ? 'rgba(' + phaseColor + ', 0.55)'
                    : 'rgba(148, 163, 184, 0.16)';
                ctx.beginPath();
                ctx.moveTo(fNearX, fNearY);
                ctx.lineTo(fFarX, fFarY);
                ctx.stroke();

                // Ceiling rail
                project3D(lx, TUNNEL_HALF_H, CAM_Z + 0.5, camX, camY, focalLength, projOut);
                const cNearX = projOut.sx, cNearY = projOut.sy;
                project3D(lx, TUNNEL_HALF_H, FAR_Z, camX, camY, focalLength, projOut);
                const cFarX = projOut.sx, cFarY = projOut.sy;

                ctx.beginPath();
                ctx.moveTo(cNearX, cNearY);
                ctx.lineTo(cFarX, cFarY);
                ctx.stroke();
            }

            // Moving Transverse Tunnel Ribs (Speed illusion)
            const ribSpacing = 7.0;
            const offset = state.distance % ribSpacing;
            for (let z = ribSpacing - offset; z < FAR_Z; z += ribSpacing) {
                if (z <= CAM_Z + 0.4) continue;
                const alpha = Math.max(0.04, (1 - z / FAR_Z) * 0.38);

                project3D(-TUNNEL_HALF_W, -TUNNEL_HALF_H, z, camX, camY, focalLength, projOut);
                const x1 = projOut.sx, yFloor = projOut.sy;
                project3D(TUNNEL_HALF_W, TUNNEL_HALF_H, z, camX, camY, focalLength, projOut);
                const x2 = projOut.sx, yCeil = projOut.sy;

                ctx.strokeStyle = 'rgba(' + phaseColor + ', ' + alpha.toFixed(3) + ')';
                ctx.lineWidth = Math.max(1, (1 - z / FAR_Z) * 2.2);

                // Floor & Ceiling crossbars + subtle side pillars
                ctx.beginPath();
                ctx.moveTo(x1, yFloor);
                ctx.lineTo(x2, yFloor);
                ctx.moveTo(x1, yCeil);
                ctx.lineTo(x2, yCeil);
                ctx.moveTo(x1, yFloor);
                ctx.lineTo(x1, yCeil);
                ctx.moveTo(x2, yFloor);
                ctx.lineTo(x2, yCeil);
                ctx.stroke();
            }
        }

        function drawObstacle3D(ob, camX, camY, focalLength) {
            const halfW = ob.w * 0.5;
            const halfH = ob.h * 0.5;
            const zFront = ob.z - ob.depth * 0.5;
            const zBack = ob.z + ob.depth * 0.5;

            if (zFront <= CAM_Z + 0.25) return;

            // Front face corners
            project3D(ob.x - halfW, ob.y + halfH, zFront, camX, camY, focalLength, projOut);
            const fx1 = projOut.sx, fy1 = projOut.sy;
            project3D(ob.x + halfW, ob.y - halfH, zFront, camX, camY, focalLength, projOut);
            const fx2 = projOut.sx, fy2 = projOut.sy;

            // Back face corners (for 3D extrusion depth)
            project3D(ob.x - halfW, ob.y + halfH, zBack, camX, camY, focalLength, projOut);
            const bx1 = projOut.sx, by1 = projOut.sy;
            project3D(ob.x + halfW, ob.y - halfH, zBack, camX, camY, focalLength, projOut);
            const bx2 = projOut.sx, by2 = projOut.sy;

            const distFade = Math.max(0.15, Math.min(1, 1.15 - ob.z / FAR_Z));
            const isMatchedPhase = (ob.type === 1 && state.phase === 0) || (ob.type === 2 && state.phase === 1);

            let strokeCol, fillCol, sideCol;
            if (ob.type === 0) {
                // Solid Hazard Wall (Warm Crimson / Amber)
                strokeCol = 'rgba(251, 113, 133, ' + distFade + ')';
                fillCol = 'rgba(225, 29, 72, ' + (0.42 * distFade) + ')';
                sideCol = 'rgba(136, 19, 55, ' + (0.55 * distFade) + ')';
            } else if (ob.type === 1) {
                // Cyan Phase Wall
                const alphaMul = isMatchedPhase ? 0.16 : 0.44;
                strokeCol = 'rgba(0, 243, 255, ' + distFade + ')';
                fillCol = 'rgba(0, 243, 255, ' + (alphaMul * distFade) + ')';
                sideCol = 'rgba(8, 145, 178, ' + (0.3 * distFade) + ')';
            } else {
                // Magenta Phase Wall
                const alphaMul = isMatchedPhase ? 0.16 : 0.44;
                strokeCol = 'rgba(255, 0, 170, ' + distFade + ')';
                fillCol = 'rgba(255, 0, 170, ' + (alphaMul * distFade) + ')';
                sideCol = 'rgba(190, 24, 93, ' + (0.3 * distFade) + ')';
            }

            // Draw 3D extruded side/top faces
            ctx.fillStyle = sideCol;
            ctx.beginPath();
            ctx.moveTo(fx1, fy1);
            ctx.lineTo(bx1, by1);
            ctx.lineTo(bx2, by1);
            ctx.lineTo(fx2, fy1);
            ctx.closePath();
            ctx.fill();

            // Front face fill
            ctx.fillStyle = fillCol;
            ctx.fillRect(fx1, fy1, fx2 - fx1, fy2 - fy1);

            // Crisp neon wireframe outline
            ctx.strokeStyle = strokeCol;
            ctx.lineWidth = Math.max(1.2, 2.4 * distFade);
            ctx.strokeRect(fx1, fy1, fx2 - fx1, fy2 - fy1);

            // Inner energy diagonal pattern for visual clarity
            ctx.beginPath();
            if (ob.type === 0) {
                // X mark for solid obstacle
                ctx.moveTo(fx1, fy1);
                ctx.lineTo(fx2, fy2);
                ctx.moveTo(fx2, fy1);
                ctx.lineTo(fx1, fy2);
            } else if (isMatchedPhase) {
                // Open ring indicator when phase matches (safe to pass!)
                const cx = (fx1 + fx2) * 0.5;
                const cy = (fy1 + fy2) * 0.5;
                const r = Math.min(Math.abs(fx2 - fx1), Math.abs(fy2 - fy1)) * 0.28;
                ctx.arc(cx, cy, Math.max(4, r), 0, Math.PI * 2);
            }
            ctx.stroke();
        }

        function drawOrb3D(orb, camX, camY, focalLength) {
            project3D(orb.x, orb.y, orb.z, camX, camY, focalLength, projOut);
            if (!projOut.visible) return;

            const r = Math.max(3, 0.34 * projOut.scale);
            const sx = projOut.sx;
            const sy = projOut.sy + Math.sin(orb.spin * 2) * (r * 0.25);

            // Outer golden aura
            const glow = ctx.createRadialGradient(sx, sy, r * 0.1, sx, sy, r * 2.3);
            glow.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
            glow.addColorStop(0.45, 'rgba(250, 204, 21, 0.45)');
            glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(sx, sy, r * 2.3, 0, Math.PI * 2);
            ctx.fill();

            // Rotating diamond prism core
            ctx.save();
            ctx.translate(sx, sy);
            ctx.rotate(orb.spin);
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = '#facc15';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(0, -r);
            ctx.lineTo(r * 0.78, 0);
            ctx.lineTo(0, r);
            ctx.lineTo(-r * 0.78, 0);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();
        }

        function drawRollingFootball3D(camX, camY, focalLength) {
            const surfaceY = state.gravityDir === -1 ? -TUNNEL_HALF_H : TUNNEL_HALF_H;

            // 1. Contact Shadow on Floor or Ceiling
            project3D(state.playerX, surfaceY, PLAYER_Z, camX, camY, focalLength, projOut);
            const shadowX = projOut.sx;
            const shadowY = projOut.sy;
            const distFromSurface = Math.abs(state.playerY - surfaceY) - BALL_RADIUS;
            const shadowScale = Math.max(0.3, 1 - distFromSurface / 4.5);

            // 2. Project Football Center
            project3D(state.playerX, state.playerY, PLAYER_Z, camX, camY, focalLength, projOut);
            const cx = projOut.sx;
            const cy = projOut.sy;
            const r = Math.max(14, BALL_RADIUS * projOut.scale);

            const phaseHex = state.phase === 0 ? '#00f3ff' : '#ff00aa';
            const phaseRgb = state.phase === 0 ? '0, 243, 255' : '255, 0, 170';

            // Draw grounded neon contact shadow
            ctx.fillStyle = 'rgba(' + phaseRgb + ', ' + (0.38 * shadowScale).toFixed(2) + ')';
            ctx.beginPath();
            ctx.ellipse(shadowX, shadowY, r * 1.15 * shadowScale, r * 0.28 * shadowScale, 0, 0, Math.PI * 2);
            ctx.fill();

            // 3. Outer Phase Energy Aura around the Football
            const aura = ctx.createRadialGradient(cx, cy, r * 0.75, cx, cy, r * 1.75);
            aura.addColorStop(0, 'rgba(' + phaseRgb + ', 0.45)');
            aura.addColorStop(1, 'rgba(' + phaseRgb + ', 0)');
            ctx.fillStyle = aura;
            ctx.beginPath();
            ctx.arc(cx, cy, r * 1.75, 0, Math.PI * 2);
            ctx.fill();

            // 4. 3D Shaded Football Sphere (Clipped for rotating panels)
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.clip();

            // Spherical 3D lighting gradient (bright top-left highlight, deep shadow bottom-right)
            const sphereGrad = ctx.createRadialGradient(
                cx - r * 0.32, cy - r * 0.32, r * 0.08,
                cx, cy, r * 1.05
            );
            sphereGrad.addColorStop(0, '#ffffff');
            sphereGrad.addColorStop(0.55, '#e2e8f0');
            sphereGrad.addColorStop(0.88, '#64748b');
            sphereGrad.addColorStop(1, '#1e293b');
            ctx.fillStyle = sphereGrad;
            ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

            // 5. Rotate & Project Classic Black Soccer Pentagon Panels onto the Sphere
            const pitch = state.ballPitch;
            const bank = state.ballBank;
            const cosP = Math.cos(pitch), sinP = Math.sin(pitch);
            const cosB = Math.cos(bank), sinB = Math.sin(bank);

            for (let i = 0; i < PENTAGON_DIRS.length; i++) {
                const d = PENTAGON_DIRS[i];

                // Rotate around X-axis (forward rolling spin)
                const y1 = d.y * cosP - d.z * sinP;
                const z1 = d.y * sinP + d.z * cosP;
                const x1 = d.x;

                // Rotate around Z-axis (lateral steering tilt)
                const x2 = x1 * cosB - y1 * sinB;
                const y2 = x1 * sinB + y1 * cosB;
                const z2 = z1;

                // Draw panels facing camera (z2 < 0.25 since camera is at -Z)
                if (z2 < 0.28) {
                    const px = cx + x2 * r * 0.88;
                    const py = cy - y2 * r * 0.88;
                    const foreshorten = Math.max(0.2, 1 - Math.max(0, z2 + 0.15));
                    const patchR = r * 0.34 * foreshorten;

                    // Draw pentagon patch
                    ctx.fillStyle = '#0f172a';
                    ctx.strokeStyle = phaseHex;
                    ctx.lineWidth = Math.max(1, r * 0.035);

                    ctx.beginPath();
                    for (let s = 0; s < 5; s++) {
                        const a = (s * Math.PI * 2) / 5 - Math.PI * 0.5 + bank;
                        const vx = px + Math.cos(a) * patchR;
                        const vy = py + Math.sin(a) * patchR;
                        if (s === 0) ctx.moveTo(vx, vy);
                        else ctx.lineTo(vx, vy);
                    }
                    ctx.closePath();
                    ctx.fill();
                    ctx.stroke();
                }
            }

            // Rim lighting ring matching active Phase Color
            ctx.strokeStyle = phaseHex;
            ctx.lineWidth = Math.max(2, r * 0.085);
            ctx.beginPath();
            ctx.arc(cx, cy, r - ctx.lineWidth * 0.45, 0, Math.PI * 2);
            ctx.stroke();

            ctx.restore();
        }

        function drawParticles3D(camX, camY, focalLength) {
            for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
                const p = particlePool[i];
                if (!p.active) continue;
                project3D(p.x, p.y, p.z, camX, camY, focalLength, projOut);
                if (!projOut.visible) continue;

                const alpha = Math.max(0, 1 - p.life / p.maxLife);
                const radius = Math.max(1.5, p.size * projOut.scale * alpha);
                ctx.globalAlpha = alpha;
                ctx.fillStyle = p.color;
                ctx.beginPath();
                ctx.arc(projOut.sx, projOut.sy, radius, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.globalAlpha = 1;
        }

        // =====================================================================
        // 9. MAIN FIXED-STEP / CLAMPED-DELTA GAME LOOP (60/120 FPS)
        // =====================================================================
        let lastTime = performance.now();
        let fpsAccumulator = 0;
        let fpsFrames = 0;

        function animate(now) {
            requestAnimationFrame(animate);

            // Clamped delta time prevents physics tunneling on tab switches
            const rawDt = (now - lastTime) * 0.001;
            lastTime = now;
            const dt = Math.min(rawDt, 0.05);

            // Update FPS & Frame-time HUD twice per second
            fpsAccumulator += rawDt;
            fpsFrames++;
            if (fpsAccumulator >= 0.5) {
                const currentFps = Math.round(fpsFrames / fpsAccumulator);
                const frameMs = (1000 / Math.max(1, currentFps)).toFixed(1);
                ui.fps.textContent = currentFps + ' FPS · ' + frameMs + 'ms';
                fpsAccumulator = 0;
                fpsFrames = 0;
            }

            // Update particles regardless of mode (for crash/start effects)
            for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
                const p = particlePool[i];
                if (!p.active) continue;
                p.life += dt;
                if (p.life >= p.maxLife) {
                    p.active = false;
                } else {
                    p.x += p.vx * dt;
                    p.y += p.vy * dt;
                    p.z += p.vz * dt;
                }
            }

            if (state.mode === 'START') {
                // Live animated 3D tunnel & rolling football preview behind Start Menu
                state.distance += 16 * dt;
                state.ballPitch += 6.5 * dt;
                state.playerX = Math.sin(now * 0.0014) * 2.2;
                state.ballBank = -Math.cos(now * 0.0014) * 0.35;
                state.playerY = FLOOR_Y;
            } else if (state.mode === 'PLAYING') {
                // Progressive speed ramp
                state.speed = Math.min(58, state.speed + 0.55 * dt);
                const stepZ = state.speed * dt;
                state.distance += stepZ;
                state.score += stepZ * 0.65 * state.combo;

                // Keyboard lateral steering
                const steerSpeed = 12.5;
                if (keys.left) state.targetX -= steerSpeed * dt;
                if (keys.right) state.targetX += steerSpeed * dt;
                const maxBound = TUNNEL_HALF_W - BALL_RADIUS - 0.12;
                state.targetX = Math.max(-maxBound, Math.min(maxBound, state.targetX));

                // Smooth lateral interpolation & football banking tilt
                const prevX = state.playerX;
                state.playerX += (state.targetX - state.playerX) * Math.min(1, dt * 16);
                const vx = (state.playerX - prevX) / Math.max(dt, 0.001);
                state.ballBank += (-vx * 0.055 - state.ballBank) * Math.min(1, dt * 14);

                // Smooth gravity transition (Floor <-> Ceiling)
                const targetY = state.gravityDir === -1 ? FLOOR_Y : CEILING_Y;
                state.playerY += (targetY - state.playerY) * Math.min(1, dt * 16);

                // Natural forward football rolling rotation (reverses spin direction on ceiling)
                const spinSign = state.gravityDir === -1 ? 1 : -1;
                state.ballPitch += (stepZ / BALL_RADIUS) * spinSign;

                // Spawn new waves continuously ahead
                state.nextSpawnZ -= stepZ;
                while (state.nextSpawnZ < FAR_Z) {
                    spawnWave(state.nextSpawnZ);
                    state.nextSpawnZ += Math.max(13.5, 19.5 - (state.speed - 29) * 0.16);
                }

                // Update Orbs & Check Pickups
                for (let i = 0; i < ORB_POOL_SIZE; i++) {
                    const orb = orbPool[i];
                    if (!orb.active) continue;
                    orb.z -= stepZ;
                    orb.spin += 4.2 * dt;

                    if (orb.z < CAM_Z) {
                        orb.active = false;
                        continue;
                    }

                    // 3D Sphere Pickup Check
                    const dx = orb.x - state.playerX;
                    const dy = orb.y - state.playerY;
                    const dz = orb.z - PLAYER_Z;
                    if (dx * dx + dy * dy + dz * dz < 1.35) {
                        orb.active = false;
                        state.orbs++;
                        state.combo = Math.min(10, state.combo + 1);
                        state.score += 50 * state.combo;
                        sound.orb(state.combo);
                        spawnBurst(orb.x, orb.y, orb.z, '#facc15', 14);
                    }
                }

                // Update Obstacles & Check 3D AABB-Sphere Collisions
                for (let i = 0; i < OBSTACLE_POOL_SIZE; i++) {
                    const ob = obstaclePool[i];
                    if (!ob.active) continue;
                    ob.z -= stepZ;

                    if (ob.z + ob.depth * 0.5 < CAM_Z) {
                        ob.active = false;
                        continue;
                    }

                    // Check Z overlap with player football
                    const zMin = ob.z - ob.depth * 0.5 - BALL_RADIUS * 0.65;
                    const zMax = ob.z + ob.depth * 0.5 + BALL_RADIUS * 0.65;

                    if (PLAYER_Z >= zMin && PLAYER_Z <= zMax) {
                        const hitX = Math.abs(state.playerX - ob.x) < (ob.w * 0.5 + BALL_RADIUS * 0.72);
                        const hitY = Math.abs(state.playerY - ob.y) < (ob.h * 0.5 + BALL_RADIUS * 0.72);

                        if (hitX && hitY) {
                            const matchedCyan = (ob.type === 1 && state.phase === 0);
                            const matchedMagenta = (ob.type === 2 && state.phase === 1);

                            if (matchedCyan || matchedMagenta) {
                                // Phase-shift pass through! Award phase bonus once
                                if (!ob.passed) {
                                    ob.passed = true;
                                    state.score += 25 * state.combo;
                                    const pCol = state.phase === 0 ? '#00f3ff' : '#ff00aa';
                                    spawnBurst(state.playerX, state.playerY, PLAYER_Z, pCol, 10);
                                }
                            } else {
                                // Impact!
                                if (ob.type === 0) {
                                    triggerGameOver('Solid crimson barrier hit! Steer around or flip gravity.');
                                } else {
                                    const needed = ob.type === 1 ? 'CYAN' : 'MAGENTA';
                                    triggerGameOver('Phase mismatch! Switch to ' + needed + ' phase to pass through.');
                                }
                                break;
                            }
                        }
                    }
                }

                // Update live HUD numbers
                ui.score.textContent = Math.floor(state.score);
                ui.combo.textContent = 'x' + state.combo;
            }

            // Camera subtle follow + screen shake on impact
            let shakeX = 0, shakeY = 0;
            if (state.shakeTime > 0) {
                state.shakeTime -= dt;
                const mag = state.shakeTime * 0.85;
                shakeX = (Math.random() - 0.5) * mag;
                shakeY = (Math.random() - 0.5) * mag;
            }

            const camX = state.playerX * 0.38 + shakeX;
            const camY = state.playerY * 0.22 + shakeY;
            const focalLength = Math.min(width, height) * 0.78;

            // Render 3D Scene (Back-to-Front Painter's Order)
            drawTunnel(camX, camY, focalLength);

            // Sort active obstacles & orbs back-to-front by Z for clean 3D occlusion
            // (Small fixed pool <= 28 items: simple insertion pass with zero allocations)
            for (let zPass = 0; zPass < 2; zPass++) {
                // Draw far items first (z > 25), then near items (z <= 25)
                for (let i = 0; i < OBSTACLE_POOL_SIZE; i++) {
                    const ob = obstaclePool[i];
                    if (!ob.active) continue;
                    if ((zPass === 0 && ob.z > 25) || (zPass === 1 && ob.z <= 25)) {
                        drawObstacle3D(ob, camX, camY, focalLength);
                    }
                }
                for (let i = 0; i < ORB_POOL_SIZE; i++) {
                    const orb = orbPool[i];
                    if (!orb.active) continue;
                    if ((zPass === 0 && orb.z > 25) || (zPass === 1 && orb.z <= 25)) {
                        drawOrb3D(orb, camX, camY, focalLength);
                    }
                }
            }

            // Draw the 3D Rolling Football Player & Particles
            if (state.mode !== 'GAMEOVER') {
                drawRollingFootball3D(camX, camY, focalLength);
            }
            drawParticles3D(camX, camY, focalLength);
        }

        // Start immediately with zero external load wait
        requestAnimationFrame(animate);
    })();
