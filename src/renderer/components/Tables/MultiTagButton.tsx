import { Language, Phrase } from 'localisation/phrases';
import { getLocalePhrase } from 'localisation/translations';
import { RendererVideo, DialogType } from 'main/types';
import { stopPropagation } from 'renderer/rendererutils';
import { Button } from '../Button/Button';
import { Tooltip } from '../Tooltip/Tooltip';
import { Dispatch, SetStateAction } from 'react';
import { FolderMessageSquareMore } from 'renderer/icons/FolderMessageSquareMore';
import { FolderMessageSquare } from 'renderer/icons/FolderMessageSquare';

type MultiTagButtonProps = {
  language: Language;
  parent: RendererVideo;
  setDialog: Dispatch<SetStateAction<DialogType>>;
  setTagDialogVideoTargetId: Dispatch<SetStateAction<string | null>>;
};

const MultiTagButton = (props: MultiTagButtonProps) => {
  const { parent, language, setTagDialogVideoTargetId, setDialog } = props;
  const group = [parent, ...parent.multiPov];

  const tagged = group.filter((rv) => rv.tag).length;
  const total = group.length;

  const tooltip =
    getLocalePhrase(language, Phrase.OpenTagDialog) + ` (${tagged}/${total})`;

  const icon =
    tagged > 0 ? (
      <FolderMessageSquareMore size={16} aria-hidden="true" />
    ) : (
      <FolderMessageSquare size={16} aria-hidden="true" />
    );

  return (
    <Tooltip content={tooltip}>
      <div>
        <Button
          variant="ghost"
          size="xs"
          aria-label={tooltip}
          onClick={(event) => {
            stopPropagation(event);
            setTagDialogVideoTargetId(parent.uniqueId);
            setDialog(DialogType.TAG);
          }}
          className="h-7 w-7 p-0 text-foreground-lighter hover:bg-white/10 hover:text-popover-foreground"
        >
          {icon}
        </Button>
      </div>
    </Tooltip>
  );
};

export default MultiTagButton;
