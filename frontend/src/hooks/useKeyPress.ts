import { useEffect } from 'react';
import { useGameStore } from '../store/gameStore';
import { useSettingsStore } from '../store/settingsStore';
import { soundManager } from '../services/soundManager';
import { isReverseDirection, isTypingTarget } from '../utils/direction';
import { directionForKey } from '../utils/singlePlayer';

export const useKeyPress = () => {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Read at input time instead of replacing the listener on each room tick.
      const { connected, gameState, room, mySnakeId, moveSnake, pauseGame, resumeGame } =
        useGameStore.getState();
      if (!connected || event.altKey || event.ctrlKey || event.metaKey || isTypingTarget(event.target)) {
        return;
      }

      const { controlScheme, keyBindings } = useSettingsStore.getState();
      const key = event.key === ' ' ? 'Space' : event.key;
      const direction = directionForKey(key, controlScheme === 'custom' ? keyBindings : undefined);
      if (direction) {
        event.preventDefault();

        if (event.repeat || gameState !== 'PLAYING') {
          return;
        }

        const mySnake = room?.players.find((player) => player.id === mySnakeId);
        if (
          !mySnake || mySnake.alive === false || mySnake.direction === direction ||
          isReverseDirection(mySnake.direction, direction)
        ) {
          return;
        }

        soundManager.playTurn();
        moveSnake(direction);
        return;
      }

      if (key.toLowerCase() !== keyBindings.pause.toLowerCase()) {
        return;
      }

      event.preventDefault();
      if (event.repeat) {
        return;
      }

      if (gameState === 'PLAYING') {
        pauseGame();
      } else if (gameState === 'PAUSED') {
        resumeGame();
      }
    };

    window.addEventListener('keydown', handleKeyDown, { passive: false });
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
};
