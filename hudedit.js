// --- js/hudedit.js ---

const DEFAULT_KEYBINDS = {
    MOVE_UP: 'KeyW',
    MOVE_DOWN: 'KeyS',
    MOVE_LEFT: 'KeyA',
    MOVE_RIGHT: 'KeyD',
    HIT: 'KeyQ',
    DASH: 'KeyF',
    BLOCK: 'KeyX',
    SPEC: 'KeyE',
    JUMP: 'Space',
    ULTI: 'KeyG'
};

const KEYBIND_STORAGE_KEY = 'hud_keybinds_v1';

const ELEMENT_TO_ACTION = {
    hitBtn: 'HIT',
    dashBtn: 'DASH',
    blockBtn: 'BLOCK',
    specBtn: 'SPEC',
    jumpBtn: 'JUMP'
};

const ACTION_LABELS = {
    MOVE_UP: 'Mover Arriba',
    MOVE_DOWN: 'Mover Abajo',
    MOVE_LEFT: 'Mover Izquierda',
    MOVE_RIGHT: 'Mover Derecha',
    HIT: 'Hit',
    DASH: 'Dash',
    BLOCK: 'Block',
    SPEC: 'Spec',
    JUMP: 'Jump',
    ULTI: 'Ulti'
};

function loadKeybinds() {
    try {
        const raw = localStorage.getItem(KEYBIND_STORAGE_KEY);
        if (!raw) return { ...DEFAULT_KEYBINDS };
        const parsed = JSON.parse(raw);
        return { ...DEFAULT_KEYBINDS, ...(parsed || {}) };
    } catch (_) {
        return { ...DEFAULT_KEYBINDS };
    }
}

function saveKeybinds(binds) {
    try {
        localStorage.setItem(KEYBIND_STORAGE_KEY, JSON.stringify(binds));
    } catch (_) {}
}

function formatKeyCode(code) {
    if (!code) return '---';
    if (code === 'Space') return 'SPACE';
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    if (code.startsWith('Numpad')) return 'NUM ' + code.slice(6);
    if (code === 'ArrowUp') return '↑';
    if (code === 'ArrowDown') return '↓';
    if (code === 'ArrowLeft') return '←';
    if (code === 'ArrowRight') return '→';
    if (code === 'ShiftLeft' || code === 'ShiftRight') return 'SHIFT';
    if (code === 'ControlLeft' || code === 'ControlRight') return 'CTRL';
    if (code === 'AltLeft' || code === 'AltRight') return 'ALT';
    return code.toUpperCase();
}

let currentKeybinds = loadKeybinds();

window.HUDKeybinds = {
    defaults: { ...DEFAULT_KEYBINDS },
    getAll() {
        return { ...currentKeybinds };
    },
    get(action) {
        return currentKeybinds[action] || DEFAULT_KEYBINDS[action];
    },
    set(action, code) {
        if (!Object.prototype.hasOwnProperty.call(DEFAULT_KEYBINDS, action) || !code) return;
        const prevAction = Object.keys(currentKeybinds).find(k => k !== action && currentKeybinds[k] === code);
        const oldCode = currentKeybinds[action];
        currentKeybinds[action] = code;
        if (prevAction) {
            currentKeybinds[prevAction] = oldCode;
        }
        saveKeybinds(currentKeybinds);
        if (window.HUDEditor && typeof window.HUDEditor.syncKeybindSelect === 'function') {
            window.HUDEditor.syncKeybindSelect();
        }
    },
    reset() {
        currentKeybinds = { ...DEFAULT_KEYBINDS };
        saveKeybinds(currentKeybinds);
        if (window.HUDEditor && typeof window.HUDEditor.syncKeybindSelect === 'function') {
            window.HUDEditor.syncKeybindSelect();
        }
    },
    format: formatKeyCode,
    getActionForEvent(e) {
        const code = e.code || '';
        const key = (e.key || '').toLowerCase();

        const matchByCode = (targetCode) => {
            if (!targetCode) return false;
            if (code === targetCode) return true;
            if (targetCode === 'Space' && key === ' ') return true;
            if (targetCode.startsWith('Key') && key === targetCode.slice(3).toLowerCase()) return true;
            return false;
        };

        if (matchByCode(currentKeybinds.MOVE_UP) || code === 'ArrowUp' || key === 'arrowup') return { type: 'move', dir: 'up' };
        if (matchByCode(currentKeybinds.MOVE_DOWN) || code === 'ArrowDown' || key === 'arrowdown') return { type: 'move', dir: 'down' };
        if (matchByCode(currentKeybinds.MOVE_LEFT) || code === 'ArrowLeft' || key === 'arrowleft') return { type: 'move', dir: 'left' };
        if (matchByCode(currentKeybinds.MOVE_RIGHT) || code === 'ArrowRight' || key === 'arrowright') return { type: 'move', dir: 'right' };

        if (matchByCode(currentKeybinds.HIT)) return { type: 'action', action: 'HIT' };
        if (matchByCode(currentKeybinds.DASH)) return { type: 'action', action: 'DASH' };
        if (matchByCode(currentKeybinds.BLOCK)) return { type: 'action', action: 'BLOCK' };
        if (matchByCode(currentKeybinds.SPEC)) return { type: 'action', action: 'SPEC' };
        if (matchByCode(currentKeybinds.JUMP)) return { type: 'action', action: 'JUMP' };
        if (matchByCode(currentKeybinds.ULTI)) return { type: 'action', action: 'ULTI' };

        return null;
    }
};

window.HUDEditor = {
    draggableIds: ['dashBtn', 'hitBtn', 'blockBtn', 'specBtn', 'jumpBtn'],
    selectedElement: null,
    isDragging: false,
    dragOffsetX: 0,
    dragOffsetY: 0,
    listeningAction: null,

    init() {
        this.draggables = this.draggableIds.map(id => document.getElementById(id)).filter(Boolean);
        this.cleanUltiDragState();
        this.createControlPanel();
        this.bindEvents();
        this.loadSavedPositions();
    },

    cleanUltiDragState() {
        localStorage.removeItem('hud_pos_ultiBtn');
        const ultiEl = document.getElementById('ultiBtn');
        if (!ultiEl) return;
        ultiEl.classList.remove('hud-editing');
        ultiEl.style.position = '';
        ultiEl.style.left = '';
        ultiEl.style.top = '';
        ultiEl.style.transform = '';
        ultiEl.style.opacity = '';
        ultiEl.style.outline = '';
        delete ultiEl.dataset.scale;
        delete ultiEl.dataset.opacity;
    },

    createControlPanel() {
        const panel = document.createElement('div');
        panel.id = 'hudScaleControlPanel';
        panel.className = 'hud-top-bar';
        panel.innerHTML = `
            <div class="hud-top-sliders">
                <label class="hud-mini-field">
                    <span>Tam</span>
                    <input type="range" id="hudScaleInputSlider" min="0.5" max="2.0" step="0.05" value="1.0">
                    <span id="hudScaleInputVal">100%</span>
                </label>
                <label class="hud-mini-field">
                    <span>Opa</span>
                    <input type="range" id="hudOpacityInputSlider" min="0.0" max="1.0" step="0.05" value="1.0">
                    <span id="hudOpacityInputVal">100%</span>
                </label>
            </div>
            <div class="hud-top-keys">
                <select id="hudKeyActionSelect" class="hud-key-select" aria-label="Acción para cambiar tecla">
                    <option value="MOVE_UP">Arriba</option>
                    <option value="MOVE_DOWN">Abajo</option>
                    <option value="MOVE_LEFT">Izquierda</option>
                    <option value="MOVE_RIGHT">Derecha</option>
                    <option value="HIT">Hit</option>
                    <option value="DASH">Dash</option>
                    <option value="BLOCK">Block</option>
                    <option value="SPEC">Spec</option>
                    <option value="JUMP">Jump</option>
                    <option value="ULTI">Ulti (tecla)</option>
                </select>
                <button type="button" id="hudKeyBindBtn" class="hud-key-bind-btn">Tecla: G</button>
                <button type="button" id="hudResetKeysBtn" class="hud-keybind-reset">Reset</button>
            </div>
        `;
        document.body.appendChild(panel);

        this.panel = panel;
        this.scaleSlider = document.getElementById('hudScaleInputSlider');
        this.scaleVal = document.getElementById('hudScaleInputVal');
        this.opacitySlider = document.getElementById('hudOpacityInputSlider');
        this.opacityVal = document.getElementById('hudOpacityInputVal');
        this.keyActionSelect = document.getElementById('hudKeyActionSelect');
        this.keyBindBtn = document.getElementById('hudKeyBindBtn');
        this.resetKeysBtn = document.getElementById('hudResetKeysBtn');

        this.syncKeybindSelect();
    },

    syncKeybindSelect() {
        if (!this.keyActionSelect || !this.keyBindBtn) return;
        const action = this.keyActionSelect.value || 'ULTI';
        if (this.listeningAction === action) {
            this.keyBindBtn.textContent = 'Pulsa...';
            this.keyBindBtn.classList.add('listening');
        } else {
            this.keyBindBtn.textContent = `Tecla: ${formatKeyCode(currentKeybinds[action])}`;
            this.keyBindBtn.classList.remove('listening');
        }
    },

    bindEvents() {
        if (this.keyActionSelect) {
            this.keyActionSelect.addEventListener('change', e => {
                e.stopPropagation();
                this.listeningAction = null;
                this.syncKeybindSelect();
            });
            this.keyActionSelect.addEventListener('pointerdown', e => e.stopPropagation());
        }

        if (this.keyBindBtn) {
            this.keyBindBtn.addEventListener('click', e => {
                e.stopPropagation();
                const action = this.keyActionSelect ? this.keyActionSelect.value : 'ULTI';
                this.listeningAction = (this.listeningAction === action) ? null : action;
                this.syncKeybindSelect();
            });
        }

        if (this.resetKeysBtn) {
            this.resetKeysBtn.addEventListener('click', e => {
                e.stopPropagation();
                this.listeningAction = null;
                window.HUDKeybinds.reset();
                this.syncKeybindSelect();
            });
        }

        window.addEventListener('keydown', e => {
            if (!this.listeningAction) return;
            e.preventDefault();
            e.stopPropagation();

            if (e.code === 'Escape') {
                this.listeningAction = null;
                this.syncKeybindSelect();
                return;
            }

            const code = e.code || '';
            if (!code) return;

            window.HUDKeybinds.set(this.listeningAction, code);
            this.listeningAction = null;
            this.syncKeybindSelect();
        }, true);

        if (this.scaleSlider) {
            this.scaleSlider.addEventListener('input', e => {
                if (!this.selectedElement) return;
                const val = parseFloat(e.target.value);
                this.applyScale(this.selectedElement, val);
                this.scaleVal.textContent = `${Math.round(val * 100)}%`;
                this.saveState(this.selectedElement);
            });
        }

        if (this.opacitySlider) {
            this.opacitySlider.addEventListener('input', e => {
                if (!this.selectedElement) return;
                const val = parseFloat(e.target.value);
                this.applyOpacity(this.selectedElement, val);
                this.opacityVal.textContent = `${Math.round(val * 100)}%`;
                this.saveState(this.selectedElement);
            });
        }

        this.draggables.forEach(el => {
            el.addEventListener('pointerdown', e => {
                if (!window.GameConfig || !window.GameConfig.hudEditing) return;

                if (this.selectedElement && this.selectedElement !== el) {
                    this.selectedElement.style.outline = 'none';
                }

                this.selectedElement = el;
                this.selectedElement.style.outline = '2px solid #ffd700';

                const mappedAction = ELEMENT_TO_ACTION[el.id];
                if (mappedAction && this.keyActionSelect) {
                    this.keyActionSelect.value = mappedAction;
                    this.listeningAction = null;
                    this.syncKeybindSelect();
                }

                this.updatePanelValues(this.selectedElement);
                this.panel.style.display = 'flex';

                this.isDragging = true;
                const rect = el.getBoundingClientRect();
                this.dragOffsetX = e.clientX - rect.left;
                this.dragOffsetY = e.clientY - rect.top;

                el.setPointerCapture(e.pointerId);
                e.stopPropagation();
            });

            el.addEventListener('pointermove', e => {
                if (!this.isDragging || this.selectedElement !== el) return;

                let newLeft = e.clientX - this.dragOffsetX;
                let newTop = e.clientY - this.dragOffsetY;

                const rect = el.getBoundingClientRect();
                newLeft = Math.max(0, Math.min(newLeft, window.innerWidth - rect.width));
                newTop = Math.max(0, Math.min(newTop, window.innerHeight - rect.height));

                el.style.position = 'fixed';
                el.style.left = `${newLeft}px`;
                el.style.top = `${newTop}px`;
            });

            el.addEventListener('pointerup', e => {
                if (!this.isDragging || this.selectedElement !== el) return;
                this.isDragging = false;
                el.releasePointerCapture(e.pointerId);
                this.saveState(el);
            });
        });
    },

    setEditingMode(enabled) {
        this.cleanUltiDragState();
        this.draggables.forEach(el => el.classList.toggle('hud-editing', enabled));
        this.listeningAction = null;
        this.syncKeybindSelect();
        if (!enabled) {
            if (this.panel) this.panel.style.display = 'none';
            if (this.selectedElement) {
                this.selectedElement.style.outline = 'none';
                this.selectedElement = null;
            }
        } else if (this.panel) {
            this.panel.style.display = 'flex';
        }
    },

    resetHUD() {
        this.draggableIds.forEach(id => localStorage.removeItem(`hud_pos_${id}`));
        this.cleanUltiDragState();
        this.draggables.forEach(el => {
            el.style.position = ''; el.style.left = ''; el.style.top = ''; el.style.transform = ''; el.style.opacity = '1';
            el.style.removeProperty('--hud-scale'); el.dataset.scale = '1.0'; el.dataset.opacity = '1.0';
            el.style.outline = 'none';
        });
        this.listeningAction = null;
        window.HUDKeybinds.reset();
        this.syncKeybindSelect();
        if (this.panel && (!window.GameConfig || !window.GameConfig.hudEditing)) {
            this.panel.style.display = 'none';
        }
        this.selectedElement = null;
    },

    applyScale(el, scale) {
        el.dataset.scale = scale;
        el.style.setProperty('--hud-scale', scale);
        el.style.transform = `scale(${scale})`;
    },

    applyOpacity(el, opacity) {
        el.dataset.opacity = opacity;
        el.style.opacity = opacity;
    },

    saveState(el) {
        if (!el || el.id === 'ultiBtn') return;
        const data = {
            left: el.style.left,
            top: el.style.top,
            scale: el.dataset.scale || '1.0',
            opacity: el.dataset.opacity || '1.0'
        };
        localStorage.setItem(`hud_pos_${el.id}`, JSON.stringify(data));
    },

    updatePanelValues(el) {
        const curScale = parseFloat(el.dataset.scale || '1.0');
        const curOpacity = parseFloat(el.dataset.opacity || '1.0');

        this.scaleSlider.value = curScale;
        this.scaleVal.textContent = `${Math.round(curScale * 100)}%`;

        this.opacitySlider.value = curOpacity;
        this.opacityVal.textContent = `${Math.round(curOpacity * 100)}%`;
    },

    loadSavedPositions() {
        this.cleanUltiDragState();
        this.draggableIds.forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;

            const savedData = localStorage.getItem(`hud_pos_${id}`);
            if (savedData) {
                try {
                    const data = JSON.parse(savedData);
                    if (data.left && data.top) {
                        el.style.position = 'fixed';
                        el.style.left = data.left;
                        el.style.top = data.top;
                    }
                    if (data.scale) this.applyScale(el, parseFloat(data.scale));
                    if (data.opacity) this.applyOpacity(el, parseFloat(data.opacity));
                } catch (err) {
                    console.error("Error al cargar posición del HUD:", err);
                }
            }
        });
    }
};

document.addEventListener('DOMContentLoaded', () => {
    window.HUDEditor.init();
});

