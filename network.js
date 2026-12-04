// network.js - Conexión P2P con códigos de 5 dígitos vía PeerJS
(function() {
    const PEER_PREFIX = "ddk-combat-room-";

    window.Network = {
        peer: null,
        conn: null,
        dataChannel: null, // Alias para compatibilidad
        conexion: null,    // Alias para compatibilidad con combate.js
        isConnected: false,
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
                if (this.conn) {
                    this.conn.close();
                    this.conn = null;
                }
                if (this.peer) {
                    this.peer.destroy();
                    this.peer = null;
                }
            } catch (e) {}
            this.dataChannel = null;
            this.conexion = null;
            this.isConnected = false;
        },

        crearSalaP2P: function(onCodeGenerated, onConnected, onError) {
            if (typeof Peer === "undefined") {
                if (onError) onError("No se cargó PeerJS. Revisa tu conexión a internet.");
                return;
            }

            this.limpiarConexion();

            const roomCode = this.generarCodigo5Digitos();
            this.roomCode = roomCode;
            const hostPeerId = PEER_PREFIX + roomCode;

            this.peer = new Peer(hostPeerId, {
                debug: 0
            });

            this.peer.on("open", () => {
                if (onCodeGenerated) onCodeGenerated(roomCode);
            });

            this.peer.on("connection", (incomingConn) => {
                this.conn = incomingConn;
                this.setupConnectionEvents(onConnected);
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

            this.peer.on("open", () => {
                const targetHostId = PEER_PREFIX + cleanCode;
                const outgoingConn = this.peer.connect(targetHostId, {
                    reliable: true
                });

                this.conn = outgoingConn;
                this.setupConnectionEvents(() => {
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

        setupConnectionEvents: function(onConnected, onConnError) {
            if (!this.conn) return;

            const wrapper = {
                get open() {
                    return !!(window.Network.conn && window.Network.conn.open);
                },
                send: (payload) => {
                    if (window.Network.conn && window.Network.conn.open) {
                        window.Network.conn.send(payload);
                    }
                }
            };

            this.dataChannel = wrapper;
            this.conexion = wrapper;

            this.conn.on("open", () => {
                this.isConnected = true;
                if (onConnected) onConnected();
                if (typeof this.onConnectedCallback === "function") {
                    this.onConnectedCallback();
                }
                if (typeof window.setupNetworkCallbacks === "function") {
                    window.setupNetworkCallbacks();
                }
            });

            this.conn.on("data", (rawData) => {
                try {
                    const data = typeof rawData === "string" ? JSON.parse(rawData) : rawData;
                    if (typeof window.handleNetworkData === "function") {
                        window.handleNetworkData(data);
                    }
                } catch (e) {
                    console.error("Error leyendo paquete P2P:", e);
                }
            });

            this.conn.on("close", () => {
                this.isConnected = false;
                if (typeof window.onRemotePlayerDisconnected === "function") {
                    window.onRemotePlayerDisconnected();
                }
            });

            this.conn.on("error", (err) => {
                console.error("Error en canal P2P:", err);
                this.isConnected = false;
                if (onConnError) onConnError(err.message || "Error en la conexión");
            });
        },

        enviarDatos: function(data) {
            if (this.conn && this.conn.open) {
                this.conn.send(JSON.stringify(data));
            }
        }
    };
})();

