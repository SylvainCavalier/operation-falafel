// "Opération Falafel": an arcade game drawn on a canvas, served on the home page.
// Standalone bundle (no Stimulus). The game runs client-side and the best score is kept in
// localStorage. Players who typed a pseudo under the game also post each run to the
// leaderboard (see GameRun for the plausibility check).

const W = 480
const H = 320
const GROUND = 274
const CENTER = W / 2
const CACTUS_OFFSET = 44
const HERO_HEIGHT = 96
const GRAVITY = 230
const THROW_COOLDOWN = 0.28
// Throw animation: wind-up frame, then the falafel leaves the hand on the release frame.
const THROW_WINDUP = 0.06
const THROW_DURATION = 0.24
// The judoka: shows up at each of these times (faster the second time), cannot be hit,
// and must be held back by mashing.
const BOSS = { times: [ 30, 60 ], speeds: [ 55, 70 ], height: 150, pushback: 6, duration: 6, tapPoints: 5, reach: 42, speech: 1.5, minTapGap: 0.05 }
// "Aura farming": unlocked by surviving the first judoka. Scares every regular enemy away
// and slows the judoka down while the animation plays.
const SPECIAL = { cooldown: 10, duration: 1.3, bossSlowdown: 0.25, button: { x: CENTER - 62, y: 8, width: 124, height: 24 } }
const BEST_KEY = "game:best"
const MUTED_KEY = "game:muted"
const PSEUDO_KEY = "game:pseudo"

// Colours and faces. The fonts are the page's own (see
// application.tailwind.css); they are requested up front so the canvas can use them.
const INK = "#00329e"
const PINK = "#f90290"
const bodyFont = (size) => `700 ${size}px "Plus Jakarta Sans", Arial, sans-serif`
const displayFont = (size) => `400 ${size}px "Bebas Neue", "Arial Narrow", Impact, sans-serif`

const ENEMIES = {
  melenchon: { height: 84, speed: 64, hp: 1, points: 20, color: "#c0392b" },
  lepen: { height: 86, speed: 44, hp: 2, points: 40, color: "#1c2996" },
  macron: { height: 84, speed: 52, hp: 1, points: 30, color: "#e0a700" }
}

const store = {
  get(key) {
    try { return window.localStorage.getItem(key) } catch { return null }
  },
  set(key, value) {
    try { window.localStorage.setItem(key, value) } catch { /* private mode: ignore */ }
  }
}

const lerp = (from, to, t) => from + (to - from) * t

class Sound {
  constructor(urls) {
    this.urls = urls
    this.buffers = {}
    this.context = null
    this.music = null
    this.musicWanted = false
    this.muted = store.get(MUTED_KEY) === "1"
  }

  // Browsers only allow audio after a user gesture: called from the first tap.
  unlock() {
    if (!this.context) {
      const AudioContext = window.AudioContext || window.webkitAudioContext
      if (!AudioContext) return
      this.context = new AudioContext()
      Object.entries(this.urls).forEach(([ name, url ]) => this.load(name, url))
    }
    if (this.context.state === "suspended") this.context.resume()
  }

  async load(name, url) {
    try {
      const response = await fetch(url)
      if (!response.ok) return
      this.buffers[name] = await this.context.decodeAudioData(await response.arrayBuffer())
      if (name === "music" && this.musicWanted) this.startMusic()
    } catch { /* a missing sound must never break the game */ }
  }

  source(name, volume, loop = false) {
    const source = this.context.createBufferSource()
    const gain = this.context.createGain()
    source.buffer = this.buffers[name]
    source.loop = loop
    gain.gain.value = volume
    source.connect(gain).connect(this.context.destination)
    source.start()
    return source
  }

  play(name, volume = 0.8) {
    if (this.muted || !this.context || !this.buffers[name]) return
    this.source(name, volume)
  }

  startMusic() {
    this.musicWanted = true
    if (this.muted || this.music || !this.context || !this.buffers.music) return
    this.music = this.source("music", 0.3, true)
  }

  stopMusic() {
    this.musicWanted = false
    this.haltMusic()
  }

  haltMusic() {
    if (!this.music) return
    try { this.music.stop() } catch { /* already stopped */ }
    this.music = null
  }

  setMuted(muted) {
    this.muted = muted
    store.set(MUTED_KEY, muted ? "1" : "0")
    if (muted) this.haltMusic()
    else if (this.musicWanted) this.startMusic()
  }

  pause(paused) {
    if (!this.context) return
    if (paused) this.context.suspend()
    else this.context.resume()
  }

  close() {
    this.haltMusic()
    if (this.context) this.context.close()
  }
}

class Game {
  constructor(root) {
    this.root = root
    this.canvas = root.querySelector("[data-game-canvas]")
    this.muteButton = root.querySelector("[data-game-mute]")
    this.pseudoInput = root.querySelector("[data-game-pseudo]")
    this.ctx = this.canvas.getContext("2d")

    const assets = JSON.parse(root.dataset.gameAssets)
    this.images = {}
    Object.entries(assets.images).forEach(([ name, url ]) => {
      const image = new Image()
      image.src = url
      this.images[name] = image
    })
    this.sound = new Sound(assets.sounds)

    this.best = parseInt(store.get(BEST_KEY), 10) || 0
    this.reducedMotion = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
    this.state = "ready"
    this.clock = 0
    this.reset()

    this.onPointer = this.onPointer.bind(this)
    this.onKey = this.onKey.bind(this)
    this.onVisibility = this.onVisibility.bind(this)
    this.onMute = this.onMute.bind(this)
    this.onPseudo = this.onPseudo.bind(this)
    this.frame = this.frame.bind(this)

    this.canvas.addEventListener("pointerdown", this.onPointer)
    window.addEventListener("keydown", this.onKey)
    document.addEventListener("visibilitychange", this.onVisibility)
    this.muteButton?.addEventListener("click", this.onMute)
    this.renderMuteButton()
    if (this.pseudoInput) {
      this.pseudoInput.value = store.get(PSEUDO_KEY) || ""
      this.pseudoInput.addEventListener("change", this.onPseudo)
    }

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(this.canvas)
    this.resize()

    this.lastTime = null
    this.raf = requestAnimationFrame(this.frame)
  }

  destroy() {
    cancelAnimationFrame(this.raf)
    window.removeEventListener("keydown", this.onKey)
    document.removeEventListener("visibilitychange", this.onVisibility)
    this.resizeObserver.disconnect()
    this.sound.close()
  }

  reset() {
    this.score = 0
    this.time = 0
    this.enemies = []
    this.falafels = []
    this.popups = []
    this.debris = []
    this.cacti = { "-1": true, "1": true }
    this.spawnIn = 0.6
    this.cooldown = 0
    this.throwTime = null
    this.pendingThrow = null
    this.facing = 1
    this.hero = { y: 0, vy: 0, rotation: 0 }
    this.stateTime = 0
    this.boss = null
    this.bossCount = 0
    this.shake = 0
    this.special = { unlocked: false, cooldown: 0, anim: 0, bolts: [], boltIn: 0 }
  }

  start() {
    this.reset()
    this.unsavedScore = null
    this.state = "playing"
    this.sound.startMusic()
  }

  // --- Input -----------------------------------------------------------------

  onPointer(event) {
    event.preventDefault()
    const rect = this.canvas.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width * W
    const y = (event.clientY - rect.top) / rect.height * H
    const button = SPECIAL.button
    const onSpecial = x > button.x - 10 && x < button.x + button.width + 10 && y < button.y + button.height + 12
    if (onSpecial && this.state === "playing" && this.special.unlocked) {
      this.sound.unlock()
      return this.triggerSpecial()
    }
    this.act(x < CENTER ? -1 : 1)
  }

  onKey(event) {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
    if (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, button, a")) return

    if (event.key === "ArrowLeft" || event.key === "q" || event.key === "a") this.act(-1)
    else if (event.key === "ArrowRight" || event.key === "d") this.act(1)
    else if (event.key === " " || event.key === "Enter") this.act(this.facing)
    else if ((event.key === "ArrowUp" || event.key === "z" || event.key === "w") && this.state === "playing") this.triggerSpecial()
    else return
    event.preventDefault()
  }

  act(side) {
    this.sound.unlock()
    if (this.state === "playing" && this.boss) this.tapBoss()
    else if (this.state === "playing") this.throwFalafel(side)
    else if (this.state === "ready" || (this.state === "over" && this.stateTime > 0.7)) this.start()
  }

  onVisibility() {
    this.sound.pause(document.hidden)
    this.lastTime = null
  }

  onMute() {
    this.sound.unlock()
    this.sound.setMuted(!this.sound.muted)
    this.renderMuteButton()
  }

  renderMuteButton() {
    if (!this.muteButton) return
    this.muteButton.textContent = this.sound.muted ? "Son coupé" : "Son activé"
    this.muteButton.setAttribute("aria-pressed", String(this.sound.muted))
  }

  // --- Simulation ------------------------------------------------------------

  frame(timestamp) {
    if (!this.canvas.isConnected) return this.destroy()

    const dt = this.lastTime === null ? 0 : Math.min((timestamp - this.lastTime) / 1000, 0.05)
    this.lastTime = timestamp
    if (!document.hidden) {
      this.update(dt)
      this.draw()
    }
    this.raf = requestAnimationFrame(this.frame)
  }

  update(dt) {
    this.clock += dt
    this.stateTime += dt
    this.shake = Math.max(0, this.shake - dt)
    this.updatePopups(dt)
    this.updateDebris(dt)

    if (this.state === "playing") this.updatePlaying(dt)
    else if (this.state === "dying") this.updateDying(dt)
    else this.updateFleeing(dt)
  }

  updatePlaying(dt) {
    this.time += dt
    this.cooldown -= dt
    this.updateThrow(dt)
    this.updateFalafels(dt)
    this.updateSpecial(dt)

    if (!this.boss && this.bossCount < BOSS.times.length && this.time >= BOSS.times[this.bossCount]) this.startBoss()
    if (this.boss) {
      this.updateBoss(dt)
      if (this.state === "playing") this.updateFleeing(dt)
      return
    }

    this.spawnIn -= dt
    if (this.spawnIn <= 0) this.spawn()

    const pace = lerp(1.15, 1.8, this.difficulty)
    for (const enemy of this.enemies) {
      if (enemy.fleeing) continue
      enemy.stagger = Math.max(0, enemy.stagger - dt)
      if (enemy.stagger === 0) enemy.x += enemy.direction * enemy.type.speed * pace * dt

      const distance = Math.abs(enemy.x - CENTER)
      if (this.cacti[enemy.side] && distance <= CACTUS_OFFSET + 12) {
        this.cacti[enemy.side] = false
        this.debris.push({ x: CENTER + enemy.side * CACTUS_OFFSET, y: GROUND, vx: enemy.side * 40, vy: -210, rotation: 0 })
        this.flee(enemy, "Aïe !")
        this.sound.play("sting")
      } else if (distance <= 20) {
        return this.die()
      }
    }
    this.updateFleeing(dt)
  }

  startBoss() {
    const side = Math.random() < 0.5 ? -1 : 1
    this.enemies.forEach((enemy) => { enemy.fleeing = true })
    this.pendingThrow = null
    this.facing = side
    this.boss = { side, x: CENTER + side * (W / 2 + 70), speed: BOSS.speeds[this.bossCount], phase: "approach",
                  timer: BOSS.duration, stride: 0, step: 0, lastTap: -1 }
    this.popup(this.bossCount === 0 ? "Teddy Riner !" : "Teddy Riner revient !", CENTER, 70, PINK)
    this.bossCount += 1
  }

  updateBoss(dt) {
    const boss = this.boss
    if (boss.phase === "speech") {
      boss.timer -= dt
      if (boss.timer <= 0) boss.phase = "leave"
      return
    }

    // Each heavy step shakes the screen.
    boss.stride += dt * (boss.phase === "leave" ? 8 : 4.5)
    const step = Math.floor(boss.stride / Math.PI)
    if (step !== boss.step) {
      boss.step = step
      this.shake = 0.25
      this.sound.play("stomp", 0.7)
    }

    if (boss.phase === "approach") {
      boss.timer -= dt
      boss.x -= boss.side * boss.speed * (this.special.anim > 0 ? SPECIAL.bossSlowdown : 1) * dt
      if (Math.abs(boss.x - CENTER) <= BOSS.reach) return this.die()
      if (boss.timer <= 0) {
        boss.phase = "speech"
        boss.timer = BOSS.speech
      }
    } else {
      boss.x += boss.side * 110 * dt
      if (Math.abs(boss.x - CENTER) > W / 2 + 90) {
        this.boss = null
        this.spawnIn = 1
        if (!this.special.unlocked) {
          this.special.unlocked = true
          this.popup("Attaque spéciale débloquée !", CENTER, 62, PINK)
        }
      }
    }
  }

  // Mashing pushes the judoka back and scores. Auto-repeat and impossible rates are ignored.
  tapBoss() {
    const boss = this.boss
    const now = performance.now() / 1000
    if (boss.phase !== "approach" || now - boss.lastTap < BOSS.minTapGap) return
    boss.lastTap = now

    const distance = Math.abs(boss.x - CENTER)
    const pushed = Math.min(distance + BOSS.pushback, Math.max(distance, W / 2 - 60))
    boss.x = CENTER + boss.side * pushed
    this.score += BOSS.tapPoints
    this.facing = boss.side
    this.throwTime = THROW_WINDUP
    this.sound.play("throw", 0.3)
  }

  updateSpecial(dt) {
    const special = this.special
    special.cooldown = Math.max(0, special.cooldown - dt)
    special.anim = Math.max(0, special.anim - dt)
    if (special.anim === 0) return

    special.boltIn -= dt
    if (special.boltIn <= 0) {
      special.boltIn = 0.09
      special.bolts = [ 0, 1, 2 ].map(() => {
        let x = 30 + Math.random() * (W - 60)
        return Array.from({ length: 8 }, (_, index) => {
          x += (Math.random() - 0.5) * 44
          return [ x, GROUND * index / 7 ]
        })
      })
    }
  }

  triggerSpecial() {
    const special = this.special
    if (this.state !== "playing" || !special.unlocked || special.cooldown > 0) return
    special.cooldown = SPECIAL.cooldown
    special.anim = SPECIAL.duration
    special.boltIn = 0
    this.pendingThrow = null
    this.throwTime = null
    for (const enemy of this.enemies) {
      if (enemy.fleeing) continue
      this.score += enemy.type.points
      this.flee(enemy, `+${enemy.type.points}`)
    }
    this.sound.play("aura", 0.8)
  }

  updateThrow(dt) {
    if (this.throwTime === null) return
    this.throwTime += dt
    if (this.pendingThrow !== null && this.throwTime >= THROW_WINDUP) {
      const side = this.pendingThrow
      this.pendingThrow = null
      this.falafels.push({ x: CENTER + side * 34, y: GROUND - HERO_HEIGHT * 0.58, vx: side * 340, vy: -40, rotation: 0 })
      this.sound.play("throw", 0.5)
    }
    if (this.throwTime >= THROW_DURATION) this.throwTime = null
  }

  updateFalafels(dt) {
    for (const falafel of this.falafels) {
      falafel.x += falafel.vx * dt
      falafel.vy += GRAVITY * dt
      falafel.y += falafel.vy * dt
      falafel.rotation += falafel.vx * dt * 0.05

      const target = this.enemies.find((enemy) => !enemy.fleeing &&
        Math.abs(falafel.x - enemy.x) < enemy.width * 0.36 && falafel.y > GROUND - enemy.type.height)
      if (target) {
        falafel.spent = true
        this.hit(target)
      } else if (falafel.y > GROUND || falafel.x < -20 || falafel.x > W + 20) {
        falafel.spent = true
      }
    }
    this.falafels = this.falafels.filter((falafel) => !falafel.spent)
  }

  updateFleeing(dt) {
    for (const enemy of this.enemies) {
      if (enemy.fleeing) enemy.x -= enemy.direction * 240 * dt
    }
    this.enemies = this.enemies.filter((enemy) => !(enemy.fleeing && (enemy.x < -60 || enemy.x > W + 60)))
  }

  updateDying(dt) {
    // Short freeze, then the hero hops up and drops out of the screen.
    if (this.stateTime < 0.45) return
    this.hero.vy += 900 * dt
    this.hero.y += this.hero.vy * dt
    this.hero.rotation += 5 * dt
    if (this.hero.y > H) {
      this.state = "over"
      this.stateTime = 0
    }
  }

  updatePopups(dt) {
    for (const popup of this.popups) {
      popup.age += dt
      popup.y -= 26 * dt
    }
    this.popups = this.popups.filter((popup) => popup.age < 0.9)
  }

  updateDebris(dt) {
    for (const piece of this.debris) {
      piece.vy += 700 * dt
      piece.x += piece.vx * dt
      piece.y += piece.vy * dt
      piece.rotation += 9 * dt
    }
    this.debris = this.debris.filter((piece) => piece.y < H + 80)
  }

  get difficulty() {
    return Math.min(this.time / 60, 1)
  }

  spawn() {
    this.spawnIn = lerp(1.3, 0.6, this.difficulty) * (0.75 + Math.random() * 0.5)

    const roll = Math.random()
    if (this.time > 10 && roll > 0.82) {
      // "En même temps": this one always shows up on both sides at once.
      this.addEnemy("macron", -1)
      this.addEnemy("macron", 1)
      this.popup("En même temps !", CENTER, 70, PINK)
    } else if (this.time > 5 && roll > 0.5) {
      this.addEnemy("lepen", Math.random() < 0.5 ? -1 : 1)
    } else {
      this.addEnemy("melenchon", Math.random() < 0.5 ? -1 : 1)
    }
  }

  addEnemy(name, side) {
    const type = ENEMIES[name]
    const image = this.images[name]
    const ratio = image.naturalWidth ? image.naturalWidth / image.naturalHeight : 0.55
    this.enemies.push({
      name, type, side,
      direction: -side,
      x: CENTER + side * (W / 2 + 40),
      width: type.height * ratio,
      hp: type.hp,
      stagger: 0,
      fleeing: false,
      phase: Math.random() * 6
    })
  }

  throwFalafel(side) {
    this.facing = side
    if (this.cooldown > 0) return
    this.cooldown = THROW_COOLDOWN
    this.throwTime = 0
    this.pendingThrow = side
  }

  hit(enemy) {
    enemy.hp -= 1
    this.sound.play("hit", 0.7)
    if (enemy.hp > 0) {
      enemy.stagger = 0.3
      enemy.x += enemy.side * 14
      this.popup("Encore !", enemy.x, GROUND - enemy.type.height - 6, "#ffffff")
      return
    }
    this.score += enemy.type.points
    this.flee(enemy, `+${enemy.type.points}`)
  }

  flee(enemy, label) {
    enemy.fleeing = true
    this.popup(label, enemy.x, GROUND - enemy.type.height - 6, PINK)
  }

  die() {
    this.state = "dying"
    this.stateTime = 0
    this.hero.vy = -330
    this.falafels = []
    this.throwTime = null
    this.pendingThrow = null
    this.enemies.forEach((enemy) => { enemy.fleeing = true })
    this.sound.stopMusic()
    this.sound.play("gameover", 0.8)
    if (this.score > this.best) {
      this.best = this.score
      store.set(BEST_KEY, String(this.best))
    }
    this.unsavedScore = this.score
    this.submitScore()
  }

  get pseudo() {
    return (this.pseudoInput?.value || "").trim()
  }

  // A pseudo typed after the game is over still saves the run that just ended.
  onPseudo() {
    store.set(PSEUDO_KEY, this.pseudo)
    this.submitScore()
  }

  // Only for players who gave a pseudo. The server keeps the best score of each pseudo.
  async submitScore() {
    const leaderboard = this.root.querySelector("[data-game-leaderboard]")
    const token = leaderboard?.dataset.token
    const score = this.unsavedScore
    if (!token || !score || !this.pseudo || this.submitting) return

    this.submitting = true
    try {
      const response = await fetch(this.root.dataset.gameScoreUrl, {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Accept": "text/vnd.turbo-stream.html",
          "Content-Type": "application/x-www-form-urlencoded",
          "X-CSRF-Token": document.querySelector("meta[name='csrf-token']")?.content || ""
        },
        body: new URLSearchParams({ pseudo: this.pseudo, score: String(score), token })
      })
      // A refused pseudo keeps the run: it is sent again once the pseudo is changed.
      if (response.ok && this.unsavedScore === score) this.unsavedScore = null
      // Accepted or not, the response re-renders the leaderboard with a fresh token.
      if (response.headers.get("Content-Type")?.includes("turbo-stream")) {
        window.Turbo?.renderStreamMessage(await response.text())
      }
    } catch { /* offline: the local best score is still kept */ }
    this.submitting = false
  }

  popup(text, x, y, color) {
    this.popups.push({ text, x, y, color, age: 0 })
  }

  // --- Rendering -------------------------------------------------------------

  resize() {
    const width = this.canvas.clientWidth
    if (!width) return
    const ratio = Math.min(window.devicePixelRatio || 1, 3)
    this.canvas.width = Math.round(width * ratio)
    this.canvas.height = Math.round(this.canvas.width * H / W)
    this.draw()
  }

  draw() {
    const ctx = this.ctx
    const scale = this.canvas.width / W
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.imageSmoothingQuality = "high"
    if (this.shake > 0 && !this.reducedMotion) {
      const amplitude = 16 * this.shake
      ctx.translate((Math.random() - 0.5) * amplitude, (Math.random() - 0.5) * amplitude)
    }

    this.drawBackground()
    for (const side of [ -1, 1 ]) {
      if (this.cacti[side]) this.drawSprite("cactus", CENTER + side * CACTUS_OFFSET, GROUND, 40, { color: "#2e9e4f" })
    }
    for (const piece of this.debris) {
      this.drawSprite("cactus", piece.x, piece.y, 40, { rotation: piece.rotation, color: "#2e9e4f" })
    }

    for (const enemy of this.enemies) this.drawEnemy(enemy)
    if (this.special.anim > 0) this.drawAura()
    this.drawHero()
    if (this.boss) this.drawBoss()
    if (this.special.anim > 0) this.drawSpecial()

    for (const falafel of this.falafels) {
      this.drawSprite("falafel", falafel.x, falafel.y + 7, 14, { rotation: falafel.rotation, color: "#a8691f", pivot: 0.5 })
    }
    for (const popup of this.popups) {
      ctx.globalAlpha = 1 - popup.age / 0.9
      this.text(popup.text, popup.x, popup.y, 15, popup.color)
      ctx.globalAlpha = 1
    }

    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    this.drawHud()
    if (this.state === "playing" && this.boss?.phase === "approach") this.drawMashButton()
    if (this.state === "playing" && this.special.unlocked) this.drawSpecialButton()
    if (this.state === "ready") this.drawPanel("Opération Falafel", [ "Repoussez les adversaires à coups de falafels.", "Touchez à gauche ou à droite pour lancer." ], "Touchez pour jouer")
    if (this.state === "over") {
      const record = this.score > 0 && this.score >= this.best ? "Nouveau record !" : `Record : ${this.best}`
      const lines = [ `Score : ${this.score}`, record ]
      if (!this.pseudo) lines.push("Indiquez un pseudo sous le jeu pour le classement.")
      this.drawPanel("Rattrapé par la polémique !", lines, this.stateTime > 0.7 ? "Touchez pour rejouer" : "")
    }
  }

  drawBackground() {
    const ctx = this.ctx
    const image = this.images.background
    if (image.complete && image.naturalWidth) {
      ctx.drawImage(image, 0, 0, W, H)
    } else {
      ctx.fillStyle = "#f5e3b5"
      ctx.fillRect(0, 0, W, H)
      ctx.fillStyle = "#ecd2a4"
      ctx.fillRect(0, GROUND - 50, W, H - GROUND + 50)
    }
  }

  drawEnemy(enemy) {
    const stride = this.clock * (enemy.fleeing ? 22 : 10) + enemy.phase
    const frozen = this.state === "dying" && this.stateTime < 0.45
    const bob = frozen ? 0 : Math.abs(Math.sin(stride)) * (enemy.fleeing ? 7 : 3)
    // Source sprites face left. Enemies walk toward the hero, and turn around to flee.
    const facesRight = enemy.fleeing ? enemy.side === 1 : enemy.side === -1
    this.drawSprite(enemy.name, enemy.x, GROUND - bob, enemy.type.height, {
      flip: facesRight,
      rotation: frozen ? 0 : Math.sin(stride) * 0.06,
      color: enemy.type.color,
      alpha: enemy.stagger > 0 && Math.floor(this.clock * 20) % 2 ? 0.5 : 1
    })
  }

  drawBoss() {
    const boss = this.boss
    const moving = this.state === "playing" && boss.phase !== "speech"
    const leaving = boss.phase === "leave"
    // The source sprite faces left.
    this.drawSprite("riner", boss.x, GROUND + 8 - (moving ? Math.abs(Math.sin(boss.stride)) * 4 : 0), BOSS.height, {
      flip: leaving ? boss.side === 1 : boss.side === -1,
      rotation: moving ? Math.sin(boss.stride) * 0.03 : 0,
      color: "#f2f2f2"
    })
    if (boss.phase === "speech") this.drawBubble("C'est pas ma guerre !", boss.x, GROUND - BOSS.height - 4)
  }

  drawBubble(content, x, y) {
    const ctx = this.ctx
    ctx.font = bodyFont(14)
    const width = ctx.measureText(content).width + 24
    const left = Math.min(Math.max(x - width / 2, 8), W - width - 8)
    const tail = Math.min(Math.max(x, left + 16), left + width - 16)

    ctx.fillStyle = "#ffffff"
    ctx.strokeStyle = INK
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.rect(left, y - 34, width, 30)
    ctx.fill()
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(tail - 7, y - 5)
    ctx.lineTo(tail, y + 6)
    ctx.lineTo(tail + 7, y - 5)
    ctx.fill()
    ctx.stroke()
    ctx.fillRect(tail - 6, y - 7, 12, 3)

    ctx.fillStyle = INK
    ctx.textAlign = "center"
    ctx.fillText(content, left + width / 2, y - 14)
  }

  drawAura() {
    const ctx = this.ctx
    const strength = this.special.anim / SPECIAL.duration
    const glow = ctx.createRadialGradient(CENTER, GROUND - 50, 10, CENTER, GROUND - 50, 130)
    glow.addColorStop(0, `rgba(249, 2, 144, ${0.75 * strength})`)
    glow.addColorStop(1, "rgba(249, 2, 144, 0)")
    ctx.fillStyle = glow
    ctx.fillRect(CENTER - 130, GROUND - 180, 260, 200)
  }

  drawSpecial() {
    const ctx = this.ctx
    const progress = 1 - this.special.anim / SPECIAL.duration

    ctx.lineJoin = "round"
    for (const [ width, color ] of [ [ 6, "rgba(249, 2, 144, 0.85)" ], [ 2, "#ffffff" ] ]) {
      ctx.lineWidth = width
      ctx.strokeStyle = color
      for (const bolt of this.special.bolts) {
        ctx.beginPath()
        bolt.forEach(([ x, y ], index) => (index ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
        ctx.stroke()
      }
    }

    // One fading flash only (no strobing), skipped for players who asked for reduced motion.
    const flash = 0.6 - progress * 3
    if (flash > 0 && !this.reducedMotion) {
      ctx.fillStyle = `rgba(255, 255, 255, ${flash})`
      ctx.fillRect(-10, -10, W + 20, H + 20)
    }

    const bob = Math.sin(this.clock * 14) * 8
    this.text("6", CENTER - 42, GROUND - 78 + bob, 24, PINK)
    this.text("7", CENTER + 46, GROUND - 78 - bob, 24, PINK)
    this.text("Aura farming !", CENTER, 120, Math.max(10, 32 * Math.min(1, progress * 6)), PINK)
  }

  drawSpecialButton() {
    const ctx = this.ctx
    const { x, y, width, height } = SPECIAL.button
    const special = this.special
    const ready = special.cooldown === 0
    const pulse = ready ? 1 + Math.sin(this.clock * 8) * 0.04 : 1

    ctx.save()
    ctx.translate(x + width / 2, y + height / 2)
    ctx.scale(pulse, pulse)
    ctx.beginPath()
    ctx.rect(-width / 2, -height / 2, width, height)
    ctx.fillStyle = ready ? PINK : "rgba(0, 50, 158, 0.85)"
    ctx.fill()
    ctx.save()
    ctx.clip()
    if (!ready) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.3)"
      ctx.fillRect(-width / 2, -height / 2, width * (1 - special.cooldown / SPECIAL.cooldown), height)
    }
    ctx.restore()
    ctx.lineWidth = 2
    ctx.strokeStyle = "#ffffff"
    ctx.stroke()
    ctx.font = displayFont(17)
    ctx.textAlign = "center"
    ctx.fillStyle = "#ffffff"
    ctx.fillText(ready ? "AURA FARMING" : `AURA : ${Math.ceil(special.cooldown)} S`, 0, 6)
    ctx.restore()
  }

  // Visual target for the mashing phase; taps anywhere on the canvas count.
  drawMashButton() {
    const ctx = this.ctx
    const pulse = 1 + Math.sin(this.clock * 16) * 0.04
    const width = 270
    const height = 30

    ctx.save()
    ctx.translate(CENTER, 298)
    ctx.fillStyle = "rgba(0, 50, 158, 0.6)"
    ctx.fillRect(-width / 2, -height / 2 - 9, width, 4)
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(-width / 2, -height / 2 - 9, width * Math.max(0, this.boss.timer / BOSS.duration), 4)
    ctx.scale(pulse, pulse)
    ctx.fillStyle = PINK
    ctx.strokeStyle = "#ffffff"
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.rect(-width / 2, -height / 2, width, height)
    ctx.fill()
    ctx.stroke()
    ctx.font = displayFont(21)
    ctx.fillStyle = "#ffffff"
    ctx.textAlign = "center"
    ctx.fillText("TAPOTEZ LE PLUS VITE POSSIBLE !", 0, 8)
    ctx.restore()
  }

  drawHero() {
    if (this.state === "over") return
    let frame = this.throwTime === null ? "hero" : this.throwTime < THROW_WINDUP ? "hero_windup" : "hero_release"
    // The "six-seven" gesture takes over during the special attack.
    if (this.special.anim > 0 && this.state === "playing") frame = Math.floor(this.special.anim * 7) % 2 ? "hero_67a" : "hero_67b"
    const idle = this.state === "playing" ? Math.sin(this.clock * 4) * 1.2 : 0
    // The source sprite faces right.
    this.drawSprite(frame, CENTER, GROUND + this.hero.y + idle, HERO_HEIGHT, {
      flip: this.facing === -1,
      rotation: this.hero.rotation,
      color: INK
    })
  }

  // Draws a sprite standing on (x, feetY). Falls back to a plain shape until the image has loaded.
  drawSprite(name, x, feetY, height, { flip = false, rotation = 0, alpha = 1, color = "#000", pivot = 0 } = {}) {
    const ctx = this.ctx
    const image = this.images[name]
    const loaded = image && image.complete && image.naturalWidth
    const width = loaded ? height * image.naturalWidth / image.naturalHeight : height * 0.5

    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(x, feetY - height * pivot)
    ctx.rotate(rotation)
    if (flip) ctx.scale(-1, 1)
    if (loaded) {
      ctx.drawImage(image, -width / 2, -height * (1 - pivot), width, height)
    } else {
      ctx.fillStyle = color
      ctx.fillRect(-width / 2, -height * (1 - pivot), width, height)
    }
    ctx.restore()
  }

  drawHud() {
    if (this.state === "ready") return
    this.text(`Score ${this.score}`, 12, 24, 16, "#ffffff", "left")
    this.text(`Record ${Math.max(this.best, this.score)}`, W - 12, 24, 16, "#ffffff", "right")
  }

  drawPanel(title, lines, action) {
    const ctx = this.ctx
    ctx.fillStyle = "rgba(0, 50, 158, 0.85)"
    ctx.fillRect(0, 0, W, H)
    this.text(title, CENTER, 112, 30, PINK)
    lines.forEach((line, index) => this.text(line, CENTER, 150 + index * 24, 15, "#ffffff"))
    if (action && Math.floor(this.clock * 2) % 2 === 0) this.text(action, CENTER, 236, 17, PINK)
  }

  // Plain text is white on a blue outline. Emphasis (pink) follows the charter: never
  // pink lettering, but white condensed capitals on a flat pink block (a "cartouche").
  text(content, x, y, size, color, align = "center") {
    if (color === PINK) return this.cartouche(content, x, y, size, align)
    const ctx = this.ctx
    ctx.font = bodyFont(size)
    ctx.textAlign = align
    ctx.lineJoin = "round"
    ctx.lineWidth = size / 4
    ctx.strokeStyle = "rgba(0, 50, 158, 0.9)"
    ctx.strokeText(content, x, y)
    ctx.fillStyle = color
    ctx.fillText(content, x, y)
  }

  cartouche(content, x, y, size, align = "center") {
    const ctx = this.ctx
    // The condensed face needs a larger body to carry the same weight as the text face.
    const body = size * 1.45
    const label = content.toUpperCase()
    ctx.font = displayFont(body)
    ctx.textAlign = align
    const width = ctx.measureText(label).width
    const pad = body * 0.22
    const left = align === "center" ? x - width / 2 : align === "right" ? x - width : x
    ctx.fillStyle = PINK
    ctx.fillRect(left - pad, y - body * 0.84, width + pad * 2, body * 1.02)
    ctx.fillStyle = "#ffffff"
    ctx.fillText(label, x, y)
  }
}

const mounted = new WeakSet()

function mount() {
  if (document.fonts?.load) [ bodyFont(16), displayFont(16) ].forEach((font) => document.fonts.load(font).catch(() => {}))
  document.querySelectorAll("[data-game]").forEach((root) => {
    if (mounted.has(root)) return
    mounted.add(root)
    new Game(root)
  })
}

// Covers both a full page load and a Turbo visit (where this module may run after turbo:load).
document.addEventListener("turbo:load", mount)
mount()
