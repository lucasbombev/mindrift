import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { Button, Input, InlineError, InfoNote, Modal } from './ui.jsx';
import { Icon } from './Icons.jsx';

function tokenFromText(text) {
  const raw = String(text || '').trim();
  try {
    const url = new URL(raw);
    const match = url.pathname.match(/\/scan\/([^/?#]+)/);
    if (match) return decodeURIComponent(match[1]);
  } catch {
    /* não é URL */
  }
  const match = raw.match(/\/scan\/([^/?#]+)/);
  if (match) return decodeURIComponent(match[1]);
  return /^[a-zA-Z0-9-]{8,}$/.test(raw) ? raw : null;
}

/**
 * Câmera de QR embutida na tela de Alugar. Abre no próprio overlay, resolve o
 * token no backend e devolve o token para a página selecionar o brinquedo.
 */
export function QrScannerModal({ open, onClose, onScanned }) {
  const [starting, setStarting] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [error, setError] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [manualLoading, setManualLoading] = useState(false);
  const scannerRef = useRef(null);
  const startingRef = useRef(false);
  const onScannedRef = useRef(onScanned);
  const startCameraRef = useRef(null);

  useEffect(() => {
    onScannedRef.current = onScanned;
  }, [onScanned]);

  const stopScanner = useCallback(async () => {
    const scanner = scannerRef.current;
    scannerRef.current = null;
    setScanning(false);
    if (scanner) {
      try {
        await scanner.stop();
      } catch {
        /* já parado */
      }
      try {
        scanner.clear();
      } catch {
        /* noop */
      }
    }
  }, []);

  const handleDecoded = useCallback(
    async (text) => {
      const token = tokenFromText(text);
      if (!token) {
        setError('Este QR não parece ser de um brinquedo. Tente o QR colado no equipamento.');
        return;
      }
      setError('');
      await stopScanner();
      onScannedRef.current?.(token);
    },
    [stopScanner],
  );

  const startCamera = useCallback(async () => {
    if (scannerRef.current || startingRef.current) return;
    startingRef.current = true;
    setStarting(true);
    setCameraError('');
    setError('');
    try {
      const { Html5Qrcode } = await import('html5-qrcode');
      if (!scannerRef.current) {
        scannerRef.current = new Html5Qrcode('qr-reader');
      }
      setScanning(true);
      await new Promise((resolve) => setTimeout(resolve, 90));
      await scannerRef.current.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 250 } },
        (decoded) => {
          void handleDecoded(decoded);
        },
        () => {},
      );
    } catch {
      setScanning(false);
      setCameraError(
        'Não foi possível abrir a câmera. Verifique a permissão do navegador ou digite o código do brinquedo.',
      );
      try {
        scannerRef.current?.clear();
      } catch {
        /* noop */
      }
      scannerRef.current = null;
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  }, [handleDecoded]);

  startCameraRef.current = startCamera;

  useEffect(() => {
    if (!open) return undefined;
    const timer = setTimeout(() => {
      startCameraRef.current?.();
    }, 180);
    return () => {
      clearTimeout(timer);
      void stopScanner();
    };
  }, [open, stopScanner]);

  const close = async () => {
    await stopScanner();
    onClose?.();
  };

  const manualSubmit = async (event) => {
    event.preventDefault();
    const code = manualCode.trim();
    if (!code) return;
    setManualLoading(true);
    setError('');
    try {
      const data = await api.get(`/scan/code/${encodeURIComponent(code)}`);
      await stopScanner();
      onScannedRef.current?.(data.cart.qrToken);
    } catch (err) {
      setError(err.message);
    } finally {
      setManualLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Escanear brinquedo"
      subtitle="Aponte a câmera para o QR colado no equipamento."
      icon="scan"
      className="qr-scanner-modal"
    >
      <div className="stack">
        <InlineError>{error}</InlineError>
        <div className="scanner-card">
          <div className="scanner-card__frame">
            <div id="qr-reader" className={`qr-reader ${scanning ? '' : 'is-hidden'}`} />
            {!scanning && (
              <div className="scanner-placeholder">
                <span className="scanner-placeholder__icon">
                  <Icon name="scan" size={44} />
                </span>
                <h2>{starting ? 'Abrindo câmera…' : 'Leitor de QR Code'}</h2>
                <p>
                  A câmera abre automaticamente. Use a traseira do celular e mantenha o QR
                  dentro do quadro.
                </p>
                <Button size="lg" icon="camera" loading={starting} onClick={startCamera}>
                  {starting ? 'Abrindo câmera…' : 'Abrir câmera e escanear'}
                </Button>
              </div>
            )}
          </div>
          {scanning && (
            <Button variant="secondary" icon="close" onClick={stopScanner} block>
              Fechar câmera
            </Button>
          )}
        </div>

        {cameraError && (
          <InfoNote tone="warning" icon="alert">
            {cameraError}
          </InfoNote>
        )}

        <form onSubmit={manualSubmit} className="scanner-manual scanner-manual--modal">
          <div className="scanner-manual__head">
            <Icon name="keyboard" size={20} />
            <div>
              <strong>Sem câmera? Digite o código</strong>
              <span>O brinquedo é selecionado automaticamente para o aluguel.</span>
            </div>
          </div>
          <div className="scanner-manual__form">
            <Input
              value={manualCode}
              onChange={(event) => setManualCode(event.target.value.toUpperCase())}
              placeholder="Ex.: D01"
              maxLength={12}
              autoCapitalize="characters"
              disabled={manualLoading}
            />
            <Button type="submit" icon="arrowRight" loading={manualLoading}>
              Abrir
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
