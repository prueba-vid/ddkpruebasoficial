// network.js - Conexión P2P con códigos de 5 dígitos vía PeerJS (Soporte multi-jugador + relay)
(function() {
    const PEER_PREFIX = "ddk-combat-room-";

    window.Network = {
        peer: null,
        conn: null,          // Última conexión activa (compatibilidad)
        connections: {},     // Mapa peerId -> DataConnection para múltiples jugadores
        dataChannel: null,   // Alias para compatibilidad
        conexion: null,      // Alias para compatibilidad con combate.js
        isConnected: false,
        isHost: false,
        myPeerId: null,
        roomCode: null,
        onConnectedCallback: null,

        generarCodigo5Digitos: function() {
            const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
            let code = "";
            for (let i = 0; i < 5; i++) {
                code += chars.charAt(Math.floor(Math.random() * chars.length));
            }
            return code;
        },

        limpiarConexion: function() {
            try {
                Object.keys(this.connections).forEach((peerId) => {
                    const c = this.connections[peerId];
                    if (c && c.open) c.close();
                });
                if (this.conn) {
                    this.conn.close();
                }
                if (this.peer) {
                    this.peer.destroy();
                }
            } catch (e) {}
            this.connections = {};
            this.conn = null;
            this.dataChannel = null;
            this.conexion = null;
            this.isConnected = false;
            this.isHost = false;
            this.myPeerId = null;
        },

        crearSalaP2P: function(onCodeGenerated, onConnected, onError) {
            if (typeof Peer === "undefined") {
                if (onError) onError("No se cargó PeerJS. Revisa tu conexión a internet.");
                return;
            }

            this.limpiarConexion();
            this.isHost = true;

            const roomCode = this.generarCodigo5Digitos();
            this.roomCode = roomCode;
            const hostPeerId = PEER_PREFIX + roomCode;

            this.peer = new Peer(hostPeerId, {
                debug: 0
            });

            this.peer.on("open", (id) => {
                this.myPeerId = id;
                if (onCodeGenerated) onCodeGenerated(roomCode);
            });

            this.peer.on("connection", (incomingConn) => {
                this.conn = incomingConn;
                this.setupConnectionEvents(incomingConn, onConnected);
            });

            this.peer.on("error", (err) => {
                console.error("Error PeerJS (Host):", err);
                if (err.type === "unavailable-id") {
                    this.crearSalaP2P(onCodeGenerated, onConnected, onError);
                } else if (onError) {
                    onError(err.message || "Error de conexión P2P");
                }
            });
        },

        unirseSalaP2P: function(roomCode, onConnected, onError) {
            if (typeof Peer === "undefined") {
                if (onError) onError("No se cargó PeerJS. Revisa tu conexión a internet.");
                return;
            }

            const cleanCode = (roomCode || "").trim().toLowerCase();
            if (cleanCode.length !== 5) {
                if (onError) onError("El código debe tener 5 caracteres.");
                return;
            }

            this.limpiarConexion();
            this.isHost = false;
            this.roomCode = cleanCode;

            this.peer = new Peer(undefined, {
                debug: 0
            });

            let settled = false;
            const timeoutId = setTimeout(() => {
                if (!settled && !this.isConnected) {
                    settled = true;
                    if (onError) onError("No se pudo conectar. Verifica el código o que el anfitrión esté activo.");
                }
            }, 12000);

            this.peer.on("open", (id) => {
                this.myPeerId = id;
                const targetHostId = PEER_PREFIX + cleanCode;
                const outgoingConn = this.peer.connect(targetHostId, {
                    reliable: true
                });

                this.conn = outgoingConn;
                this.setupConnectionEvents(outgoingConn, () => {
                    settled = true;
                    clearTimeout(timeoutId);
                    if (onConnected) onConnected();
                }, (errMsg) => {
                    if (!settled) {
                        settled = true;
                        clearTimeout(timeoutId);
                        if (onError) onError(errMsg);
                    }
                });
            });

            this.peer.on("error", (err) => {
                console.error("Error PeerJS (Cliente):", err);
                if (!settled) {
                    settled = true;
                    clearTimeout(timeoutId);
                    if (err.type === "peer-unavailable") {
                        if (onError) onError("Sala no encontrada o código incorrecto.");
                    } else if (onError) {
                        onError(err.message || "Error al conectar con la sala.");
                    }
                }
            });
        },

        refreshActiveConnectionAlias: function() {
            const openConns = Object.values(this.connections).filter(c => c && c.open);
            this.isConnected = openConns.length > 0;
            this.conn = openConns[openConns.length - 1] || null;
        },

        setupConnectionEvents: function(targetConn, onConnected, onConnError) {
            if (!targetConn) return;

            const self = this;
            const wrapper = {
                get open() {
                    return Object.values(self.connections).some(c => c && c.open);
                },
                send: (payload) => {
                    self.enviarDatos(typeof payload === "string" ? JSON.parse(payload) : payload);
                }
            };

            this.dataChannel = wrapper;
            this.conexion = wrapper;

            targetConn.on("open", () => {
                this.connections[targetConn.peer] = targetConn;
                this.conn = targetConn;
                this.isConnected = true;

                if (onConnected) onConnected();
                if (typeof this.onConnectedCallback === "function") {
                    this.onConnectedCallback(targetConn.peer);
                }
                if (typeof window.setupNetworkCallbacks === "function") {
                    window.setupNetworkCallbacks(targetConn.peer);
                }
            });

            targetConn.on("data", (rawData) => {
                try {
                    const data = typeof rawData === "string" ? JSON.parse(rawData) : rawData;
                    if (!data || !data.type) return;

                    if (!data.senderId) {
                        data.senderId = targetConn.peer;
                    }

                    // Si somos Host, retransmitir a los demás clientes excepto al emisor original
                    if (this.isHost && data.type !== "RELAY_ONLY") {
                        this.broadcastToOthers(targetConn.peer, data);
                    }

                    if (typeof window.handleNetworkData === "function") {
                        window.handleNetworkData(data);
                    }
                } catch (e) {
                    console.error("Error leyendo paquete P2P:", e);
                }
            });

            targetConn.on("close", () => {
                const disconnectedId = targetConn.peer;
                delete this.connections[disconnectedId];
                this.refreshActiveConnectionAlias();

                if (typeof window.onRemotePlayerDisconnected === "function") {
                    window.onRemotePlayerDisconnected(disconnectedId);
                }
            });

            targetConn.on("error", (err) => {
                console.error("Error en canal P2P:", err);
                const errPeerId = targetConn.peer;
                delete this.connections[errPeerId];
                this.refreshActiveConnectionAlias();

                if (typeof window.onRemotePlayerDisconnected === "function") {
                    window.onRemotePlayerDisconnected(errPeerId);
                }
                if (onConnError) onConnError(err.message || "Error en la conexión");
            });
        },

        broadcastToOthers: function(excludePeerId, data) {
            const raw = JSON.stringify(data);
            Object.keys(this.connections).forEach((peerId) => {
                if (peerId !== excludePeerId) {
                    const c = this.connections[peerId];
                    if (c && c.open) {
                        c.send(raw);
                    }
                }
            });
        },

        enviarDatos: function(data, targetPeerId = null) {
            if (!data || typeof data !== "object") return;
            const packet = Object.assign({}, data, {
                senderId: data.senderId || this.myPeerId || "local_peer"
            });
            const raw = JSON.stringify(packet);

            if (targetPeerId && this.connections[targetPeerId] && this.connections[targetPeerId].open) {
                this.connections[targetPeerId].send(raw);
                return;
            }

            Object.keys(this.connections).forEach((peerId) => {
                const c = this.connections[peerId];
                if (c && c.open) {
                    c.send(raw);
                }
            });
        }
    };
})();

