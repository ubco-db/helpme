import { useState, useEffect, useRef, useCallback } from 'react'
import type { ComponentRef } from 'react'
import FullCalendar from '@fullcalendar/react'
import timeGridPlugin from '@fullcalendar/react/timegrid'
import listPlugin from '@fullcalendar/react/list'
import dayGridPlugin from '@fullcalendar/react/daygrid'
import interactionPlugin from '@fullcalendar/react/interaction'
import themePlugin from '@fullcalendar/react/themes/classic'
import type { Event } from '@/app/typings/types'
import { Spin } from 'antd'
import { message } from '@/app/utils/antdApp'
import { API } from '@/app/api'
import { format } from 'date-fns'
import EditEventModal from './EditEventModal'
import CreateEventModal from './CreateEventModal'
import type { Calendar } from '@koh/common'
import { getErrorMessage } from '@/app/utils/generalUtils'
import { useMediaQuery } from '@/app/hooks/useMediaQuery'
import tinycolor from 'tinycolor2'
import EventTooltip from './EventTooltip'

type ScheduleProps = {
  courseId: number
  defaultView?: 'dayGridMonth' | 'timeGridWeek' | 'timeGridDay' | 'listWeek'
  condensed?: boolean
}

/**
 * Note that for mobile, the defaultView gets ovverriden to 'timeGridDay'
 */
const TAFacultySchedulePanel: React.FC<ScheduleProps> = ({
  courseId,
  defaultView = 'timeGridWeek',
  condensed = false,
}) => {
  const isMobile = useMediaQuery('(max-width: 768px)')
  const calendarRef = useRef<ComponentRef<typeof FullCalendar>>(null)
  const [editModalVisible, setEditModalVisible] = useState(false)
  const [createModalVisible, setCreateModalVisible] = useState(false)
  const [selectedEvent, setSelectedEvent] = useState<any>(null)
  const [createEvent, setCreateEvent] = useState<{ start: Date; end: Date }>()
  // see https://fullcalendar.io/docs/event-source-object#options for typing of events
  const [events, setEvents] = useState<any>([])
  const [loadingEvents, setLoadingEvents] = useState(true)

  const getEvent = useCallback(async () => {
    setLoadingEvents(true)
    try {
      const result = await API.calendar.getEvents(courseId)
      const modifiedEvents = result.map((event) => parseEvent(event))
      setEvents(modifiedEvents)
    } catch (error) {
      const errorMessage = getErrorMessage(error)
      message.error('An error occurred while fetching events: ' + errorMessage)
    } finally {
      setLoadingEvents(false)
    }
  }, [courseId, setEvents])

  useEffect(() => {
    if (courseId) {
      void getEvent()
    }
  }, [courseId, editModalVisible, createModalVisible, getEvent])

  const parseEvent = (event: Calendar) => {
    const startTime = new Date(event.start)
    const endTime = new Date(event.end)
    const contrastColor = event.color
      ? tinycolor(event.color).isDark()
        ? '#fff'
        : '#000'
      : '#fff'
    const returnEvent: Event = {
      id: event.id,
      title: event.title,
      start: startTime,
      end: endTime,
      startDate: event.startDate || null,
      locationType: event.locationType,
      locationInPerson: event.locationInPerson || null,
      locationOnline: event.locationOnline || null,
      color: event.color ?? '#3788d8',
      contrastColor,
      staffNames: event.staffNames ?? [],
    }
    if (event.endDate) {
      returnEvent['startRecur'] = event.startDate
      returnEvent['endRecur'] = event.endDate
      returnEvent['daysOfWeek'] = event.daysOfWeek
      returnEvent['startTime'] = format(startTime, 'HH:mm')
      returnEvent['endTime'] = format(endTime, 'HH:mm')
      return returnEvent
    } else {
      return returnEvent
    }
  }

  // sets default view to timeGridDay on mobile
  useEffect(() => {
    if (calendarRef.current) {
      const calendarApi = calendarRef.current.getApi()
      calendarApi.changeView(isMobile ? 'timeGridDay' : defaultView)
    }
  }, [isMobile, defaultView])

  const handleEditClick = (clickInfo: any) => {
    const selectedEvent = events.find(
      (event: any) => Number(event.id) === Number(clickInfo.event.id),
    )
    setSelectedEvent(selectedEvent)
    setEditModalVisible(true)
  }

  return (
    <div className="mb-5">
      <div
        className="absolute top-0 left-0 z-10 flex h-full w-full items-center justify-center bg-[#f8f9fb99]"
        style={{ display: loadingEvents ? 'flex' : 'none' }}
      >
        <Spin />
      </div>
      {!isNaN(courseId) && (
        <div className="mb-5">
          <FullCalendar
            selectable={true}
            editable={true}
            ref={calendarRef}
            plugins={[
              timeGridPlugin,
              dayGridPlugin,
              listPlugin,
              interactionPlugin,
              themePlugin,
            ]}
            eventClick={handleEditClick}
            select={(select) => {
              setCreateEvent({
                start: select.start,
                end: select.end,
              })
              setCreateModalVisible(true)
            }}
            eventResizableFromStart={false} // prevents you from being able to click and drag to change the start time of the event (that would require extra logic to implement properly)
            eventDurationEditable={false} // prevents you from being able to click and drag to change the duration (end time) of the event (that would require extra logic to implement properly)
            events={events}
            scrollTime="10:00:00"
            nowIndicator={true}
            allDaySlot={!condensed}
            slotMinTime="08:00:00"
            initialView={defaultView} // doing isMobile ? 'timeGridDay' : defaultView doesn't work since isMobile is initially false
            initialEvents={events}
            headerToolbar={{
              start: 'title',
              center: `dayGridMonth timeGridWeek ${isMobile ? 'timeGridDay ' : ''}listWeek`, // only show timeGridDay on mobile since it's kinda unnecessary on desktop
              end: 'addEventButton today prev,next',
            }}
            buttons={{
              addEventButton: {
                text: 'Add Event',
                click: () => {
                  const now = new Date()
                  // Round to nearest 5 minutes
                  now.setMinutes(Math.round(now.getMinutes() / 5) * 5, 0, 0)
                  const oneHourLater = new Date(now.getTime() + 60 * 60 * 1000)
                  setCreateEvent({
                    start: now,
                    end: oneHourLater,
                  })
                  setCreateModalVisible(true)
                },
              },
            }}

            height={condensed ? '56.5em' : '60em'}
            // FullCalendar v7's classic theme no longer bolds day headers (v6 did).
            dayHeaderClass="font-bold"
            eventContent={(info) => <EventTooltip info={info} />} // custom event tooltip
          />
          <EditEventModal
            visible={editModalVisible}
            onClose={() => setEditModalVisible(false)}
            event={selectedEvent}
            courseId={courseId}
          />
          <CreateEventModal
            visible={createModalVisible}
            onClose={() => setCreateModalVisible(false)}
            event={createEvent}
            courseId={courseId}
          />
        </div>
      )}
    </div>
  )
}

export default TAFacultySchedulePanel
