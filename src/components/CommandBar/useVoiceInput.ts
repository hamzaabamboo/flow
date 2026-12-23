import { useCallback, useEffect, useRef, useState } from 'react';
import { useToaster } from '../../contexts/ToasterContext';

type SpeechRecognitionConstructor = new () => SpeechRecognition;

interface SpeechWindow extends Window {
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
  SpeechRecognition?: SpeechRecognitionConstructor;
}

export function useVoiceInput(onTranscript: (transcript: string) => void) {
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const { toast } = useToaster();

  const cancel = useCallback(() => {
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    setIsListening(false);
  }, []);

  useEffect(() => cancel, [cancel]);

  const toggle = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      return;
    }

    const speechWindow = window as SpeechWindow;
    const Recognition = speechWindow.webkitSpeechRecognition ?? speechWindow.SpeechRecognition;
    if (!Recognition) {
      toast?.('Your browser does not support voice input', { type: 'error' });
      return;
    }

    const recognition = new Recognition();
    recognitionRef.current = recognition;
    recognition.lang = navigator.language;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    const isCurrent = () => recognitionRef.current === recognition;

    recognition.onstart = () => setIsListening(true);
    recognition.onresult = (event) => {
      if (isCurrent()) onTranscript(event.results[0][0].transcript);
    };
    // oxlint-disable-next-line unicorn/prefer-add-event-listener
    recognition.onerror = () => {
      if (isCurrent()) toast?.('Voice input failed. Please try again', { type: 'error' });
    };
    recognition.onend = () => {
      if (!isCurrent()) return;
      recognitionRef.current = null;
      setIsListening(false);
    };

    recognition.start();
  };

  return { isListening, toggle, cancel };
}
