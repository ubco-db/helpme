import { useState, useEffect, useRef, useCallback } from 'react'
import type { ComponentRef } from 'react'
import FullCalendar from '@fullcalendar/react'
import timeGridPlugin from '@fullcalendar/react/timegrid'
import listPlugin from '@fullcalendar/react/list'
import dayGridPlugin from '@fullcalendar/react/daygrid'
import themePlugin from '@fullcalendar/react/themes/classic'
import { Spin } from 'antd'
import { message } from '@/app/utils/antdApp'
import { API } from '@/app/api'
import { format } from 'date-fns'
import type { Calendar } from '@koh/common'
import type { Event } from '@/app/typings/types'
import { getErrorMessage } from '@/app/utils/generalUtils'
import { useMediaQuery } from '@/app/hooks/useMediaQuery'
import tinycolor from 'tinycolor2'
import EventTooltip from './EventTooltip'

type ScheduleProps = {
  courseId: number
  defaultView?: 'dayGridMonth' | 'timeGridWeek' | 'timeGridDay' | 'listWeek'
}

/**
 * Note that for mobile, the defaultView gets ovverriden to 'timeGridDay'
 */
const StudentSchedulePanel: React.FC<ScheduleProps> = ({
  courseId,
  defaultView = 'timeGridWeek',
}) => {
  const isMobile = useMediaQuery('(max-width: 768px)')
  const [events, setEvents] = useState<any>([])
  const [loadingEvents, setLoadingEvents] = useState(true)
  const calendarRef = useRef<ComponentRef<typeof FullCalendar>>(null)

  const getEvent = useCallback(async () => {
    setLoadingEvents(true)
    try {
      const result = await API.calendar.getEvents(Number(courseId))
      const modifiedEvents = result.map((event) => parseEvent(event))
      setEvents(modifiedEvents)
    } catch (error) {
      const errorMessage = getErrorMessage(error)
      message.error('An error occurred while fetching events:' + errorMessage)
    } finally {
      setLoadingEvents(false)
    }
  }, [courseId, setEvents])

  useEffect(() => {
    if (courseId) {
      void getEvent()
    }
  }, [courseId, getEvent])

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

  return (
    <div>
      <div
        className="absolute top-0 left-0 z-10 flex h-full w-full items-center justify-center bg-[#f8f9fb99]"
        style={{ display: loadingEvents ? 'flex' : 'none' }}
      >
        <Spin />
      </div>
      <div className="mb-5">
        <FullCalendar
          selectable={false}
          editable={false}
          ref={calendarRef}
          plugins={[dayGridPlugin, timeGridPlugin, listPlugin, themePlugin]}
          events={events}
          scrollTime="10:00:00"
          nowIndicator={true}
          allDaySlot={false}
          slotMinTime="08:00:00"
          initialView={defaultView} // doing isMobile ? 'timeGridDay' : defaultView doesn't work since isMobile is initially false
          initialEvents={events}
          headerToolbar={{
            start: 'title',
            center: `dayGridMonth timeGridWeek ${isMobile ? 'timeGridDay ' : ''}listWeek`, // only show timeGridDay on mobile since it's kinda unnecessary on desktop
            end: 'today prev,next',
          }}
          height="57em"
          timeZone="local"
          // FullCalendar v7's classic theme no longer bolds day headers (v6 did).
          dayHeaderClass="font-bold"
          eventContent={(info) => <EventTooltip info={info} />} // custom event tooltip
        />
      </div>
    </div>
  )
}

export default StudentSchedulePanel
