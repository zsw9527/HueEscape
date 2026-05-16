const STORAGE_KEY = "hue_escape_progress"

const COLORS = [
  "#FF8FAB",
  "#FFD166",
  "#8EC5FF",
  "#95E1D3",
  "#B8A1FF",
  "#FFB86B",
  "#A7F3D0",
  "#F0ABFC"
]

const SKINS = [
  { id: "classic", name: "经典", cost: 0 },
  { id: "rainbow", name: "彩虹", cost: 20 },
  { id: "spark", name: "粒子", cost: 45 }
]

const DEFAULT_PROGRESS = {
  bestScore: 0,
  lastScore: 0,
  coins: 0,
  selectedSkin: "classic",
  ownedSkins: ["classic"],
  history: []
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min)
}

function pick(list) {
  return list[Math.floor(Math.random() * list.length)]
}

function distance(ax, ay, bx, by) {
  const dx = ax - bx
  const dy = ay - by
  return Math.sqrt(dx * dx + dy * dy)
}

function getRuntimeInfo() {
  if (wx.getWindowInfo && wx.getDeviceInfo) {
    return {
      ...wx.getDeviceInfo(),
      ...wx.getWindowInfo()
    }
  }

  return wx.getSystemInfoSync()
}

Page({
  data: {
    gameState: "ready",
    score: 0,
    lastScore: 0,
    bestScore: 0,
    coins: 0,
    combo: 0,
    comboProgress: 0,
    comboText: "COMBO",
    modeText: "READY",
    playerColor: COLORS[0],
    canRevive: false,
    skins: SKINS,
    selectedSkin: "classic"
  },

  onLoad() {
    this.systemInfo = getRuntimeInfo()
    this.pixelRatio = this.systemInfo.pixelRatio || 1
    this.canvasWidth = 0
    this.canvasHeight = 0
    this.ctx = null
    this.canvas = null
    this.animationTimer = null
    this.lastFrameTime = 0
    this.spawnTimer = 0
    this.elapsed = 0
    this.reviveUsed = false
    this.touching = false
    this.progress = this.loadProgress()

    this.setData({
      bestScore: this.progress.bestScore,
      lastScore: this.progress.lastScore,
      coins: this.progress.coins,
      selectedSkin: this.progress.selectedSkin
    })

    wx.showShareMenu({
      withShareTicket: true,
      menus: ["shareAppMessage", "shareTimeline"]
    })

    this.initCanvas()
  },

  onReady() {
    if (!this.ctx) {
      this.initCanvas()
    }
  },

  onUnload() {
    this.stopLoop()
  },

  onHide() {
    if (this.data.gameState === "playing") {
      this.persistProgress(false)
    }
  },

  initCanvas() {
    wx.createSelectorQuery()
      .select("#gameCanvas")
      .fields({ node: true, size: true })
      .exec((res) => {
        const canvasInfo = res && res[0]
        if (!canvasInfo || !canvasInfo.node) {
          return
        }

        const canvas = canvasInfo.node
        const ctx = canvas.getContext("2d")
        const width = canvasInfo.width || this.systemInfo.windowWidth
        const height = canvasInfo.height || this.systemInfo.windowHeight

        canvas.width = width * this.pixelRatio
        canvas.height = height * this.pixelRatio
        ctx.scale(this.pixelRatio, this.pixelRatio)

        this.canvas = canvas
        this.ctx = ctx
        this.canvasWidth = width
        this.canvasHeight = height

        this.resetGameObjects()
        this.render()
      })
  },

  resetGameObjects() {
    const radius = Math.max(16, Math.min(this.canvasWidth, this.canvasHeight) * 0.035)
    const color = pick(COLORS)

    this.player = {
      x: this.canvasWidth / 2,
      y: this.canvasHeight / 2,
      targetX: this.canvasWidth / 2,
      targetY: this.canvasHeight / 2,
      radius,
      color,
      shieldTime: 0,
      trail: []
    }

    this.blocks = []
    this.particles = []
    this.floatTexts = []
    this.scoreSavedAt = 0
    this.comboDeadline = 0
    this.frenzyTime = 0
    this.spawnTimer = 0
    this.elapsed = 0

    this.setData({
      score: 0,
      combo: 0,
      comboProgress: 0,
      comboText: "COMBO",
      modeText: "READY",
      playerColor: color,
      canRevive: false
    })
  },

  startGame() {
    if (!this.ctx) {
      this.initCanvas()
      return
    }

    this.reviveUsed = false
    this.resetGameObjects()
    this.spawnInitialBlocks()
    this.setData({
      gameState: "playing",
      modeText: "MATCH",
      canRevive: true
    })
    this.lastFrameTime = Date.now()
    this.startLoop()
  },

  reviveGame() {
    if (this.data.gameState !== "ended" || this.reviveUsed) {
      return
    }

    this.reviveUsed = true
    this.blocks = this.blocks.filter((block) => block.color === this.player.color)
    this.player.x = this.canvasWidth / 2
    this.player.y = this.canvasHeight / 2
    this.player.targetX = this.player.x
    this.player.targetY = this.player.y
    this.player.shieldTime = 2.2
    this.setData({
      gameState: "playing",
      canRevive: false,
      modeText: "REVIVE"
    })
    this.lastFrameTime = Date.now()
    this.startLoop()
  },

  startLoop() {
    this.stopLoop()

    const tick = () => {
      if (this.data.gameState !== "playing") {
        return
      }

      const now = Date.now()
      const delta = Math.min(0.033, (now - this.lastFrameTime) / 1000 || 0.016)
      this.lastFrameTime = now
      this.update(delta)
      this.render()

      if (this.canvas && this.canvas.requestAnimationFrame) {
        this.animationTimer = this.canvas.requestAnimationFrame(tick)
      } else {
        this.animationTimer = setTimeout(tick, 16)
      }
    }

    tick()
  },

  stopLoop() {
    if (!this.animationTimer) {
      return
    }

    if (this.canvas && this.canvas.cancelAnimationFrame) {
      this.canvas.cancelAnimationFrame(this.animationTimer)
    } else {
      clearTimeout(this.animationTimer)
    }
    this.animationTimer = null
  },

  update(delta) {
    this.elapsed += delta
    this.spawnTimer -= delta

    if (this.spawnTimer <= 0) {
      this.spawnBlock()
      const interval = clamp(0.82 - this.data.score * 0.014 - this.elapsed * 0.004, 0.24, 0.82)
      this.spawnTimer = interval
    }

    this.updatePlayer(delta)
    this.updateBlocks(delta)
    this.updateParticles(delta)
    this.updateFloatTexts(delta)
    this.checkCollisions()
    this.updateComboState(delta)
  },

  updatePlayer(delta) {
    const follow = 1 - Math.pow(0.0008, delta)
    const margin = this.player.radius + 8

    this.player.x += (this.player.targetX - this.player.x) * follow
    this.player.y += (this.player.targetY - this.player.y) * follow
    this.player.x = clamp(this.player.x, margin, this.canvasWidth - margin)
    this.player.y = clamp(this.player.y, margin, this.canvasHeight - margin)

    if (this.player.shieldTime > 0) {
      this.player.shieldTime -= delta
    }

    this.player.trail.unshift({
      x: this.player.x,
      y: this.player.y,
      color: this.player.color,
      life: 1
    })

    const maxTrail = this.data.selectedSkin === "rainbow" ? 18 : 10
    this.player.trail = this.player.trail
      .slice(0, maxTrail)
      .map((dot) => ({ ...dot, life: dot.life - delta * 2.2 }))
      .filter((dot) => dot.life > 0)

    if (this.data.selectedSkin === "spark" && Math.random() < 0.55) {
      this.particles.push({
        x: this.player.x + randomBetween(-this.player.radius, this.player.radius),
        y: this.player.y + randomBetween(-this.player.radius, this.player.radius),
        vx: randomBetween(-32, 32),
        vy: randomBetween(-32, 32),
        size: randomBetween(1.6, 3.4),
        color: this.player.color,
        life: 0.6,
        decay: 1.8
      })
    }
  },

  updateBlocks(delta) {
    const player = this.player

    this.blocks.forEach((block) => {
      if (this.frenzyTime > 0 && block.color === player.color) {
        const dx = player.x - block.x
        const dy = player.y - block.y
        const len = Math.max(1, Math.sqrt(dx * dx + dy * dy))
        block.vx += (dx / len) * 420 * delta
        block.vy += (dy / len) * 420 * delta
      }

      block.x += block.vx * delta
      block.y += block.vy * delta
      block.rotation += block.spin * delta
    })

    this.blocks = this.blocks.filter((block) => {
      const pad = 90
      return block.x > -pad &&
        block.x < this.canvasWidth + pad &&
        block.y > -pad &&
        block.y < this.canvasHeight + pad
    })
  },

  updateParticles(delta) {
    this.particles.forEach((particle) => {
      particle.x += particle.vx * delta
      particle.y += particle.vy * delta
      particle.vy += 80 * delta
      particle.life -= delta * particle.decay
    })
    this.particles = this.particles.filter((particle) => particle.life > 0)
  },

  updateFloatTexts(delta) {
    this.floatTexts.forEach((text) => {
      text.y -= 42 * delta
      text.life -= delta
    })
    this.floatTexts = this.floatTexts.filter((text) => text.life > 0)
  },

  updateComboState(delta) {
    const now = Date.now()
    if (this.data.combo > 0 && now > this.comboDeadline && this.frenzyTime <= 0) {
      this.setData({
        combo: 0,
        comboProgress: 0,
        comboText: "COMBO"
      })
    }

    if (this.frenzyTime > 0) {
      this.frenzyTime -= delta
      const progress = clamp((this.frenzyTime / 3.2) * 100, 0, 100)
      this.setData({
        comboProgress: progress,
        comboText: `狂暴 ${Math.ceil(this.frenzyTime)}s`,
        modeText: "FRENZY"
      })

      if (this.frenzyTime <= 0) {
        this.setData({
          combo: 0,
          comboProgress: 0,
          comboText: "COMBO",
          modeText: "MATCH"
        })
      }
    }
  },

  checkCollisions() {
    const player = this.player

    for (let i = this.blocks.length - 1; i >= 0; i -= 1) {
      const block = this.blocks[i]
      const hit = distance(player.x, player.y, block.x, block.y) < player.radius + block.size * 0.64
      if (!hit) {
        continue
      }

      if (block.color === player.color) {
        this.blocks.splice(i, 1)
        this.collectBlock(block)
      } else if (this.frenzyTime > 0 || player.shieldTime > 0) {
        this.blocks.splice(i, 1)
        this.createBurst(block.x, block.y, block.color, 3)
      } else {
        this.endGame(block)
        break
      }
    }
  },

  collectBlock(block) {
    const nextScore = this.data.score + 1
    const combo = this.data.combo + 1
    const nextColor = this.pickNextColor()

    this.player.color = nextColor
    this.player.shieldTime = Math.max(this.player.shieldTime, 0.18)
    this.comboDeadline = Date.now() + 1150

    this.createBurst(block.x, block.y, block.color, combo)
    this.floatTexts.push({
      x: block.x,
      y: block.y,
      text: combo >= 2 ? `+1 x${combo}` : "+1",
      color: block.color,
      life: 0.7
    })

    if (combo >= 5) {
      this.frenzyTime = 3.2
      this.player.shieldTime = 3.2
    }

    this.setData({
      score: nextScore,
      bestScore: Math.max(this.data.bestScore, nextScore),
      combo,
      comboProgress: this.frenzyTime > 0 ? 100 : clamp((combo / 5) * 100, 0, 100),
      comboText: this.frenzyTime > 0 ? "狂暴启动" : `COMBO x${combo}`,
      modeText: this.frenzyTime > 0 ? "FRENZY" : "MATCH",
      playerColor: nextColor
    })

    this.feedback()
    this.persistProgress(false)

    if (this.blocks.filter((item) => item.color === nextColor).length === 0) {
      this.spawnBlock(nextColor, true)
    }
  },

  endGame(block) {
    this.stopLoop()
    this.createBurst(this.player.x, this.player.y, block.color, 10)
    this.persistProgress(true)
    this.setData({
      gameState: "ended",
      lastScore: this.data.score,
      coins: this.progress.coins,
      modeText: "ENDED",
      canRevive: !this.reviveUsed
    })
    this.render()
    wx.vibrateLong()
  },

  pickNextColor() {
    let next = pick(COLORS)
    let tries = 0

    while (next === this.player.color && tries < 8) {
      next = pick(COLORS)
      tries += 1
    }

    return next
  },

  spawnInitialBlocks() {
    for (let i = 0; i < 8; i += 1) {
      this.spawnBlock(i < 2 ? this.player.color : undefined, true)
    }
  },

  spawnBlock(forcedColor, visible) {
    if (!this.canvasWidth || !this.canvasHeight) {
      return
    }

    const edge = Math.floor(Math.random() * 4)
    const size = randomBetween(24, 36)
    let x = 0
    let y = 0

    if (visible) {
      const margin = 54
      const safeTop = Math.max(96, this.systemInfo.safeArea ? this.systemInfo.safeArea.top : 0)
      const minY = Math.min(this.canvasHeight - margin, safeTop + margin)
      const maxY = Math.max(minY, this.canvasHeight - margin)

      if (edge === 0) {
        x = randomBetween(margin, this.canvasWidth - margin)
        y = minY
      } else if (edge === 1) {
        x = this.canvasWidth - margin
        y = randomBetween(minY, maxY)
      } else if (edge === 2) {
        x = randomBetween(margin, this.canvasWidth - margin)
        y = this.canvasHeight - margin
      } else {
        x = margin
        y = randomBetween(minY, maxY)
      }
    } else if (edge === 0) {
      x = randomBetween(0, this.canvasWidth)
      y = -size
    } else if (edge === 1) {
      x = this.canvasWidth + size
      y = randomBetween(0, this.canvasHeight)
    } else if (edge === 2) {
      x = randomBetween(0, this.canvasWidth)
      y = this.canvasHeight + size
    } else {
      x = -size
      y = randomBetween(0, this.canvasHeight)
    }

    const angle = Math.atan2(this.canvasHeight / 2 - y, this.canvasWidth / 2 - x)
    const difficulty = Math.min(1.8, 1 + this.data.score * 0.025 + this.elapsed * 0.01)
    const speed = randomBetween(visible ? 28 : 76, visible ? 58 : 132) * difficulty
    const angleNoise = randomBetween(visible ? -0.25 : -0.45, visible ? 0.25 : 0.45)
    const color = forcedColor || this.pickSpawnColor()

    this.blocks.push({
      x,
      y,
      size,
      color,
      vx: Math.cos(angle + angleNoise) * speed,
      vy: Math.sin(angle + angleNoise) * speed,
      rotation: randomBetween(0, Math.PI),
      spin: randomBetween(-2, 2)
    })
  },

  pickSpawnColor() {
    const colorCount = clamp(3 + Math.floor(this.data.score / 8), 3, COLORS.length)
    const available = COLORS.slice(0, colorCount)
    const shouldMatch = Math.random() < 0.34
    return shouldMatch ? this.player.color : pick(available)
  },

  createBurst(x, y, color, power) {
    const amount = clamp(8 + power * 2, 8, 26)
    for (let i = 0; i < amount; i += 1) {
      const angle = randomBetween(0, Math.PI * 2)
      const speed = randomBetween(60, 220)
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: randomBetween(2, 5),
        color,
        life: 1,
        decay: randomBetween(1.4, 2.2)
      })
    }
  },

  feedback() {
    wx.vibrateShort({ type: "light" })
  },

  render() {
    if (!this.ctx) {
      return
    }

    const ctx = this.ctx
    ctx.clearRect(0, 0, this.canvasWidth, this.canvasHeight)
    this.drawBackground(ctx)
    this.drawBlocks(ctx)
    this.drawParticles(ctx)
    this.drawPlayer(ctx)
    this.drawFloatTexts(ctx)
  },

  drawBackground(ctx) {
    const gradient = ctx.createLinearGradient(0, 0, 0, this.canvasHeight)
    gradient.addColorStop(0, "#111827")
    gradient.addColorStop(1, "#060914")
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, this.canvasWidth, this.canvasHeight)

    ctx.save()
    ctx.globalAlpha = 0.16
    ctx.strokeStyle = "#ffffff"
    ctx.lineWidth = 1
    const grid = 42
    for (let x = 0; x < this.canvasWidth; x += grid) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, this.canvasHeight)
      ctx.stroke()
    }
    for (let y = 0; y < this.canvasHeight; y += grid) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(this.canvasWidth, y)
      ctx.stroke()
    }
    ctx.restore()
  },

  drawBlocks(ctx) {
    this.blocks.forEach((block) => {
      ctx.save()
      ctx.translate(block.x, block.y)
      ctx.rotate(block.rotation)
      ctx.shadowColor = block.color
      ctx.shadowBlur = 18
      ctx.fillStyle = block.color
      ctx.globalAlpha = block.color === this.player.color ? 1 : 0.84
      ctx.fillRect(-block.size / 2, -block.size / 2, block.size, block.size)
      ctx.restore()
    })
  },

  drawParticles(ctx) {
    this.particles.forEach((particle) => {
      ctx.save()
      ctx.globalAlpha = clamp(particle.life, 0, 1)
      ctx.fillStyle = particle.color
      ctx.beginPath()
      ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    })
  },

  drawPlayer(ctx) {
    const skin = this.data.selectedSkin

    this.player.trail.forEach((dot, index) => {
      ctx.save()
      ctx.globalAlpha = dot.life * 0.34
      ctx.fillStyle = skin === "rainbow" ? COLORS[index % COLORS.length] : dot.color
      ctx.beginPath()
      ctx.arc(dot.x, dot.y, this.player.radius * (0.42 + dot.life * 0.42), 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    })

    ctx.save()
    ctx.shadowColor = this.player.color
    ctx.shadowBlur = this.frenzyTime > 0 ? 34 : 22
    ctx.fillStyle = this.player.color
    ctx.beginPath()
    ctx.arc(this.player.x, this.player.y, this.player.radius, 0, Math.PI * 2)
    ctx.fill()

    ctx.globalAlpha = 0.34
    ctx.fillStyle = "#ffffff"
    ctx.beginPath()
    ctx.arc(
      this.player.x - this.player.radius * 0.28,
      this.player.y - this.player.radius * 0.32,
      this.player.radius * 0.32,
      0,
      Math.PI * 2
    )
    ctx.fill()
    ctx.restore()

    if (this.player.shieldTime > 0 || this.frenzyTime > 0) {
      ctx.save()
      ctx.globalAlpha = 0.34 + Math.sin(Date.now() / 90) * 0.12
      ctx.strokeStyle = "#ffffff"
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(this.player.x, this.player.y, this.player.radius + 10, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }
  },

  drawFloatTexts(ctx) {
    this.floatTexts.forEach((item) => {
      ctx.save()
      ctx.globalAlpha = clamp(item.life, 0, 1)
      ctx.fillStyle = item.color
      ctx.font = "bold 18px sans-serif"
      ctx.textAlign = "center"
      ctx.fillText(item.text, item.x, item.y)
      ctx.restore()
    })
  },

  handleTouchStart(event) {
    this.touching = true
    this.applyTouch(event)
  },

  handleTouchMove(event) {
    this.applyTouch(event)
  },

  handleTouchEnd() {
    this.touching = false
  },

  applyTouch(event) {
    if (!this.player || !event.touches || !event.touches.length) {
      return
    }

    const touch = event.touches[0]
    const x = touch.x === undefined ? touch.clientX : touch.x
    const y = touch.y === undefined ? touch.clientY : touch.y
    this.player.targetX = clamp(x, this.player.radius, this.canvasWidth - this.player.radius)
    this.player.targetY = clamp(y, this.player.radius, this.canvasHeight - this.player.radius)
  },

  selectSkin(event) {
    const id = event.currentTarget.dataset.id
    const skin = SKINS.find((item) => item.id === id)
    if (!skin) {
      return
    }

    const owned = this.progress.ownedSkins.includes(id)
    if (!owned && this.progress.coins < skin.cost) {
      wx.showToast({
        title: `${skin.cost}积分解锁`,
        icon: "none"
      })
      return
    }

    if (!owned) {
      this.progress.coins -= skin.cost
      this.progress.ownedSkins.push(id)
    }

    this.progress.selectedSkin = id
    this.saveProgress()
    this.setData({
      selectedSkin: id,
      coins: this.progress.coins
    })
  },

  loadProgress() {
    try {
      const saved = wx.getStorageSync(STORAGE_KEY) || {}
      return {
        ...DEFAULT_PROGRESS,
        ...saved,
        ownedSkins: saved.ownedSkins || DEFAULT_PROGRESS.ownedSkins
      }
    } catch (error) {
      return { ...DEFAULT_PROGRESS }
    }
  },

  persistProgress(finished) {
    const score = this.data.score
    const history = this.progress.history || []
    const newCoins = Math.max(0, score - this.scoreSavedAt)

    this.progress.bestScore = Math.max(this.progress.bestScore || 0, score)
    this.progress.lastScore = finished ? score : this.progress.lastScore || 0
    this.progress.coins = (this.progress.coins || 0) + newCoins
    this.progress.currentScore = score
    this.progress.updatedAt = Date.now()

    if (finished) {
      history.unshift({
        score,
        duration: Math.floor(this.elapsed),
        createdAt: Date.now()
      })
      this.progress.history = history.slice(0, 20)
    }

    this.scoreSavedAt = score

    this.saveProgress()

    if (this.data.coins !== this.progress.coins) {
      this.setData({
        coins: this.progress.coins
      })
    }
  },

  saveProgress() {
    try {
      wx.setStorageSync(STORAGE_KEY, this.progress)
    } catch (error) {
      wx.showToast({
        title: "成绩保存失败",
        icon: "none"
      })
    }
  },

  shareTitle() {
    const score = Math.max(this.data.score, this.data.lastScore)
    const best = Math.max(this.data.bestScore, score)
    const duration = Math.max(1, Math.floor(this.elapsed))
    return `我在色块大逃亡坚持了${duration}秒，得分${score}，最高${best}，你敢试试吗？`
  },

  onShareAppMessage() {
    return {
      title: this.shareTitle(),
      path: "/pages/index/index"
    }
  },

  onShareTimeline() {
    return {
      title: this.shareTitle(),
      query: `best=${this.data.bestScore}`
    }
  }
})
