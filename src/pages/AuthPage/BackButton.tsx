import KeyboardBackspaceIcon from '@mui/icons-material/KeyboardBackspace';
import { IconButton } from '@mui/material';
import React from 'react';

interface BackButtonProps {
  onPress: () => void;
  buttonColor?: string;
}

const BackButton: React.FC<BackButtonProps> = ({
  onPress,
  buttonColor = 'rgb(var(--c-gray-500))',
}) => {
  const hadleClick = (event: any): void => {
    event.preventDefault();
    onPress?.();
  };

  return (
    <IconButton
      onClick={hadleClick}
      sx={{
        position: 'absolute',
        top: '4px',
        left: '0px',
        borderRadius: '2px',
        width: '24px',
        height: '24px',
      }}
    >
      <KeyboardBackspaceIcon sx={{ color: buttonColor, '[dir="rtl"] &': { transform: 'scaleX(-1)' } }} />
    </IconButton>
  );
};

export default BackButton;
