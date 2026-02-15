import { useGameStore } from '@/stores/gameStore';
import { MainMenu } from '@/components/game/MainMenu';
import { MapSelection } from '@/components/game/MapSelection';
import { MultiplayerMenu } from '@/components/game/MultiplayerMenu';
import { SettingsMenu } from '@/components/game/SettingsMenu';
import { GameView } from '@/components/game/GameView';
import { GameViewItadori } from '@/components/game/GameViewItadori';

const Index = () => {
  const { screen, settings } = useGameStore();

  switch (screen) {
    case 'menu':
      return <MainMenu />;
    case 'mapSelect':
      return <MapSelection />;
    case 'multiplayer':
      return <MultiplayerMenu />;
    case 'settings':
      return <SettingsMenu />;
    case 'game':
      return settings.selectedCharacter === 'itadori' ? <GameViewItadori /> : <GameView />;
    default:
      return <MainMenu />;
  }
};

export default Index;
