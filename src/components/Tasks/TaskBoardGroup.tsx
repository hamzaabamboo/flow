import { useState } from 'react';
import { Box, HStack, VStack } from 'styled-system/jsx';
import { readableTitle } from '../../shared/utils/ownerAnswer';
import { TaskMeta } from '../Agenda/TaskMeta';
import { describeDue } from '../Board/describeDue';
import { Button } from '../ui/button';
import { Heading } from '../ui/heading';
import * as Card from '../ui/styled/card';
import { Text } from '../ui/text';
import { toEvent, type ListedTask } from './taskList';

const GROUP_STEP = 10;

interface TaskBoardGroupProps {
  name: string;
  tasks: ListedTask[];
  now: Date;
  onTaskClick: (task: ListedTask) => void;
}

export function TaskBoardGroup({ name, tasks, now, onTaskClick }: TaskBoardGroupProps) {
  const [limit, setLimit] = useState(GROUP_STEP);
  const hiddenCount = Math.max(0, tasks.length - limit);

  return (
    <Card.Root as="section" aria-label={name}>
      <HStack gap="1.5" borderColor="border.subtle" borderBottomWidth="1px" py="2.5" px="3.5">
        <Heading as="h2" fontSize="sm" lineClamp="1">
          {name}
        </Heading>
        <Text color="fg.muted" fontSize="sm" fontVariantNumeric="tabular-nums">
          {tasks.length}
        </Text>
      </HStack>
      {tasks.slice(0, limit).map((task) => {
        const event = toEvent(task);
        const { text, tone } = describeDue(event, now);
        return (
          <Box
            as="button"
            key={task.id}
            onClick={() => onTaskClick(task)}
            borderColor="border.subtle"
            borderBottomWidth="1px"
            w="full"
            minH="14"
            py="2"
            px="3.5"
            textAlign="start"
            cursor="pointer"
            _last={{ borderBottomWidth: '0' }}
            _hover={{ bg: 'bg.subtle' }}
            _focusVisible={{ outlineOffset: '-2px' }}
          >
            <VStack gap="1" alignItems="start">
              <Text
                as="span"
                data-tone={tone}
                color="fg.muted"
                fontSize="xs"
                fontWeight="medium"
                fontVariantNumeric="tabular-nums"
                css={{
                  '&[data-tone=late]': { color: 'red.11' },
                  '&[data-tone=today]': { color: 'colorPalette.11' }
                }}
              >
                {text}
              </Text>
              <Text
                as="span"
                fontSize={{ base: 'md', md: 'sm' }}
                fontWeight="medium"
                lineClamp="2"
                overflowWrap="anywhere"
              >
                {readableTitle(task.title)}
              </Text>
              <HStack gap="1.5" flexWrap="wrap">
                <TaskMeta event={event} extraBadges={<></>} />
                <Text as="span" color="fg.muted" fontSize="xs">
                  {task.columnName}
                </Text>
              </HStack>
            </VStack>
          </Box>
        );
      })}
      {hiddenCount > 0 && (
        <Button
          variant="ghost"
          size="sm"
          w="full"
          h={{ base: '11', md: '9' }}
          onClick={() => setLimit(limit + GROUP_STEP)}
        >
          Show {Math.min(GROUP_STEP, hiddenCount)} more
        </Button>
      )}
    </Card.Root>
  );
}
